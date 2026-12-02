import structlog
from langchain_openai import ChatOpenAI, OpenAIEmbeddings
from langchain_qdrant import QdrantVectorStore
from qdrant_client import QdrantClient
from pinecone import Pinecone

EMBED_MODEL = "text-embedding-3-small"
CHAT_MODEL = "gpt-4o-mini"

log = structlog.get_logger()


def build_chain(url: str):
    client = QdrantClient(url=url)
    store = QdrantVectorStore(client=client, collection_name="hr-records", embedding=OpenAIEmbeddings(model=EMBED_MODEL))
    llm = ChatOpenAI(model=CHAT_MODEL, temperature=0)
    log.info("chain built", collection="hr-records")
    return store.as_retriever(search_kwargs={"k": 6}), llm


def build_archive_index(api_key: str):
    """Former employees' records, kept in a separate Pinecone index."""
    return Pinecone(api_key=api_key).Index("hr-archive")
