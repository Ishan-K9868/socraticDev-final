"""Celery tasks for project upload and processing."""

import logging
from ..services.linker import link_project as _enrich_relationships_for_visualization
from pathlib import PurePosixPath
from typing import List, Tuple

from ..config import settings
from ..celery_app import celery_app
from ..services.code_parser import CodeParserService
from ..services.graph_service import GraphService
from ..services.code_index import index
from ..services.upload_service import get_upload_service
from ..models.base import CodeEntity, EntityType

logger = logging.getLogger(__name__)


def _build_file_entities(
    files: List[Tuple[str, str]],
    project_id: str,
    parser: CodeParserService,
) -> List[CodeEntity]:
    """Create FILE entities so file-level graph view has complete node coverage."""
    file_entities: List[CodeEntity] = []
    for file_path, content in files:
        language = parser.language_detector.detect_language(file_path)
        if language is None:
            continue
        file_name = PurePosixPath(file_path.replace("\\", "/")).name
        line_count = len(content.splitlines()) if content else 0
        entity = CodeEntity(
            id=parser.build_entity_id(
                project_id=project_id,
                entity_type=EntityType.FILE,
                name=file_name,
                start_line=1,
                file_path=file_path.replace("\\", "/"),
            ),
            project_id=project_id,
            entity_type=EntityType.FILE,
            name=file_name,
            file_path=file_path.replace("\\", "/"),
            start_line=1,
            end_line=max(1, line_count),
            signature=None,
            docstring=None,
            body=None,
            language=language,
            metadata={"full_path": file_path.replace("\\", "/")},
        )
        file_entities.append(entity)
    return file_entities


@celery_app.task(bind=True, name='tasks.process_project_upload')
def process_project_upload(
    self,
    session_id: str,
    project_id: str,
    project_name: str,
    files: List[Tuple[str, str]],  # List of (file_path, content) tuples
    user_id: str,
    search_secret: str = "",
):
    """Process uploaded project: parse, extract entities, generate embeddings, store in databases.
    
    Args:
        self: Celery task instance
        session_id: Upload session identifier
        project_id: Project identifier
        project_name: Project name
        files: List of (file_path, content) tuples
        user_id: User identifier
    """
    import asyncio
    import nest_asyncio
    
    # Allow nested event loops (needed for Celery + asyncio)
    nest_asyncio.apply()
    
    # Get or create event loop
    try:
        loop = asyncio.get_event_loop()
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
    
    # Run the async processing function
    return loop.run_until_complete(_process_project_upload_async(
        session_id, project_id, project_name, files, user_id, search_secret
    ))


async def _process_project_upload_async(
    session_id: str,
    project_id: str,
    project_name: str,
    files: List[Tuple[str, str]],
    user_id: str,
    search_secret: str = "",
):
    """Async implementation of project upload processing."""
    upload_service = get_upload_service()
    neo4j_manager = None
    
    try:
        # Update session status to processing
        upload_service.update_session_status(
            session_id=session_id,
            status="processing",
            progress=0.0
        )
        
        logger.info(f"Starting processing for project {project_id} with {len(files)} files")
        
        # Step 1: Parse all files (20% of progress)
        parser = CodeParserService()
        
        all_entities = []
        all_relationships = []
        parse_errors = []
        broken = set()
        
        for file_path, content in files:
            if file_path.endswith(("tsconfig.json", "jsconfig.json")):
                continue
            try:
                result = parser.parse_file(file_path, content, project_id=project_id)
                all_entities.extend(result.entities)
                all_relationships.extend(result.relationships)
                parse_errors.extend(result.errors)
                if result.errors:
                    broken.add(file_path)
            except Exception as e:
                error_msg = f"Failed to parse {file_path}: {str(e)}"
                logger.error(error_msg)
                parse_errors.append(error_msg)
                broken.add(file_path)

        file_entities = _build_file_entities(files, project_id, parser)
        existing_entity_ids = {entity.id for entity in all_entities if entity.id}
        for file_entity in file_entities:
            file_entity.metadata["parse_error"] = file_entity.file_path in broken
            if file_entity.id not in existing_entity_ids:
                all_entities.append(file_entity)

        all_relationships = _enrich_relationships_for_visualization(all_entities, all_relationships, files)
        
        upload_service.update_session_status(
            session_id=session_id,
            progress=0.2,
            files_processed=len(files),
            errors=parse_errors
        )
        
        logger.info(
            f"Parsed {len(files)} files: "
            f"{len(all_entities)} entities, {len(all_relationships)} relationships"
        )
        
        # Step 2: Store entities and relationships in Neo4j (40% of progress)
        from ..services.neo4j_manager import Neo4jConnectionManager
        neo4j_manager = Neo4jConnectionManager()
        graph_service = GraphService(neo4j_manager)
        
        await graph_service.initialize_indexes()
        # Create project
        await graph_service.create_project(
            project_id=project_id,
            name=project_name,
            user_id=user_id,
            metadata={'file_count': len(file_entities)}
        )
        
        # Store entities
        if all_entities:
            await graph_service.create_entities(project_id, all_entities)
        
        # Store relationships
        if all_relationships:
            await graph_service.create_relationships(all_relationships)
        
        upload_service.update_session_status(
            session_id=session_id,
            progress=0.4,
            entities_extracted=len(all_entities)
        )
        
        logger.info(f"Stored {len(all_entities)} entities and {len(all_relationships)} relationships in Neo4j")
        
        # Model inference runs independently in the API worker.
        try:
            starts = {e.file_path: set() for e in file_entities}
            for entity in all_entities:
                if entity.file_path in starts:
                    starts[entity.file_path].add(entity.start_line)
            declarations = (
                (e.name, e.file_path, e.start_line, e.end_line)
                for e in all_entities
                if e.entity_type in (EntityType.FUNCTION, EntityType.CLASS)
            )
            index.stage(project_id, search_secret, files, starts, declarations)
        except Exception:
            logger.exception("Search unavailable for this upload")

        statistics = {
            'file_count': len(file_entities),
            'entity_count': len(all_entities),
            'relationship_count': len(all_relationships),
            'embedding_count': 0,
            'error_count': len(parse_errors)
        }
        
        upload_service.update_session_status(
            session_id=session_id,
            status="completed",
            progress=1.0,
            statistics=statistics
        )
        
        logger.info(f"Completed processing for project {project_id}: {statistics}")
        
        return {
            'status': 'completed',
            'statistics': statistics
        }
        
    except Exception as e:
        logger.error(f"Error processing project {project_id}: {e}", exc_info=True)
        
        upload_service.update_session_status(
            session_id=session_id,
            status="failed",
            errors=[f"Processing failed: {str(e)}"]
        )
        
        raise
    finally:
        if neo4j_manager is not None:
            try:
                await neo4j_manager.close()
            except Exception as e:
                logger.warning(f"Failed to close Neo4j manager for {project_id}: {e}")
