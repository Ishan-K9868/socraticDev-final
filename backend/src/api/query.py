"""Query API endpoints."""

from fastapi import APIRouter, HTTPException, Header
from ..services.code_index import index
from pydantic import BaseModel, Field
from typing import List, Optional

from ..services.query_service import get_query_service
from fastapi.concurrency import run_in_threadpool

router = APIRouter(prefix="/query", tags=["query"])


class FindCallersRequest(BaseModel):
    function_id: str
    project_id: str


class FindDependenciesRequest(BaseModel):
    function_id: str
    project_id: str


class ImpactAnalysisRequest(BaseModel):
    function_id: str
    project_id: str
    max_depth: int = Field(5, ge=1, le=10)


class SemanticSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    project_ids: List[str] = Field(min_length=1, max_length=5)
    preview_tokens: dict[str, str] = Field(default_factory=dict, repr=False)
    top_k: int = Field(20, ge=1, le=25)


class ContextRetrievalRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    project_id: str
    token_budget: int = Field(8000, ge=1, le=32000)
    manual_entity_ids: Optional[List[str]] = Field(None, max_length=25)


@router.post("/callers")
async def find_callers(request: FindCallersRequest):
    """Find all functions that call the specified function."""
    query_service = get_query_service()

    try:
        result = await query_service.find_callers(
            function_id=request.function_id, project_id=request.project_id
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/dependencies")
async def find_dependencies(request: FindDependenciesRequest):
    """Find all dependencies of the specified function."""
    query_service = get_query_service()

    try:
        result = await query_service.find_dependencies(
            function_id=request.function_id, project_id=request.project_id
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/impact")
async def impact_analysis(request: ImpactAnalysisRequest):
    """Perform impact analysis for a function."""
    query_service = get_query_service()

    try:
        result = await query_service.impact_analysis(
            function_id=request.function_id,
            project_id=request.project_id,
            max_depth=request.max_depth,
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/search")
async def semantic_search(
    request: SemanticSearchRequest, x_preview_token: str = Header("")
):
    for project in request.project_ids:
        token = request.preview_tokens.get(project, x_preview_token)
        await run_in_threadpool(require_index, project, token)
    results = await get_query_service().semantic_search(
        request.query, request.project_ids, request.top_k
    )
    return {"results": results, "count": len(results)}


@router.post("/context")
async def retrieve_context(
    request: ContextRetrievalRequest, x_preview_token: str = Header("")
):
    """Prepare a local preview. Only an explicit user action sends chat content."""
    await run_in_threadpool(require_index, request.project_id, x_preview_token)
    service = get_query_service()
    candidates = []
    for entity_id in request.manual_entity_ids or []:
        entity = await service._get_entity_by_id(entity_id, request.project_id)
        if entity:
            candidates.append((entity, 1.0))
    if not request.manual_entity_ids:
        results = await service.semantic_search(request.query, [request.project_id])
        candidates = [(r.entity, r.similarity) for r in results]
    blocks, entities = [], []
    used = 0
    for entity, similarity in candidates:
        body = entity.body or entity.signature or entity.name
        block = f"{entity.file_path} L{entity.start_line}–{entity.end_line}\n{body}\n"
        cost = (len(block.encode()) + 2) // 3
        if used + cost > request.token_budget:
            continue
        used += cost
        blocks.append(block)
        entities.append(
            dict(
                id=entity.id,
                name=entity.name,
                type=entity.entity_type.value,
                file_path=entity.file_path,
                start_line=entity.start_line,
                end_line=entity.end_line,
                code=body,
                similarity_score=similarity,
            )
        )
    return dict(
        context="".join(blocks),
        entities=entities,
        token_usage=dict(
            used=used,
            budget=request.token_budget,
            remaining=request.token_budget - used,
        ),
    )


class DiscoverRequest(BaseModel):
    query: str = Field("", max_length=500)
    path: str = Field("", max_length=4096)
    limit: int = Field(8, ge=1, le=25)
    keyword_only: bool = False


def require_index(project: str, token: str, retry: bool = False):
    status = index.status(project, token, retry) if token else None
    if not status:
        raise HTTPException(
            404, "Search expired or unavailable. Import the project again."
        )
    return status


@router.get("/index/{project}")
def index_status(project: str, x_preview_token: str = Header("")):
    return require_index(project, x_preview_token)


@router.post("/index/{project}/retry")
def retry_index(project: str, x_preview_token: str = Header("")):
    return require_index(project, x_preview_token, retry=True)


@router.post("/discover/{project}")
def discover(project: str, body: DiscoverRequest, x_preview_token: str = Header("")):
    require_index(project, x_preview_token)
    if bool(body.query.strip()) == bool(body.path):
        raise HTTPException(422, "Supply a query or a file path.")
    return index.search(
        project,
        body.query.strip(),
        body.path,
        body.limit,
        keyword_only=body.keyword_only,
    )
