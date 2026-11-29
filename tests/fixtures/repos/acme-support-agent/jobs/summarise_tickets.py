# Fictional nightly job: summarise yesterday's tickets for the support lead.
from openai import OpenAI
from langchain_openai import ChatOpenAI

client = OpenAI()
llm = ChatOpenAI(model="gpt-4o-mini")


def summarise(tickets):
    return llm.invoke("Summarise these support tickets:\n" + "\n".join(tickets))
