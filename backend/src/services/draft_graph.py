"""Small in-memory snapshots for Arena. Cache syntax only, never full attempts."""
from functools import lru_cache
from copy import deepcopy
from .code_parser import CodeParserService
from .linker import link_project
from ..models.base import CodeEntity, EntityType


@lru_cache(maxsize=128)
def _syntax(path, source):
    return CodeParserService().parse_file(path, source, project_id="draft")


def analyze(files):
    parser = CodeParserService()
    entities = []
    relationships = []
    for path, source in files.items():
        language = parser.language_detector.detect_language(path)
        if not language:
            continue
        result = deepcopy(_syntax(path, source))
        name = path.split("/")[-1]
        file = CodeEntity(
            id=parser.build_entity_id("draft", EntityType.FILE, name, 1, path),
            name=name,
            entity_type=EntityType.FILE,
            file_path=path,
            language=language,
            start_line=1,
            end_line=1 + source.count("\n"),
            project_id="draft",
            metadata={"parse_error": bool(result.errors)},
        )
        entities.extend([file, *result.entities])
        relationships.extend(result.relationships)
    links = link_project(entities, relationships, list(files.items()))
    nodes = {
        e.id: dict(
            id=e.id,
            type=e.entity_type.value.upper(),
            label=e.name,
            file_path=e.file_path,
            start_line=e.start_line,
            end_line=e.end_line,
            parse_error=e.metadata.get("parse_error"),
            unresolved=e.metadata.get("unresolved", []),
        )
        for e in entities
    }
    for r in links:
        if r.target_id.startswith("external:"):
            nodes[r.target_id] = dict(
                id=r.target_id,
                label=r.target_id[9:],
                type="EXTERNAL_MODULE",
                file_path="",
            )
    return dict(
        nodes=list(nodes.values()),
        edges=[
            dict(
                source=r.source_id,
                target=r.target_id,
                type=r.relationship_type.value,
                line=r.metadata.get("line"),
            )
            for r in links
        ],
    )
