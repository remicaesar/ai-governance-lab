import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders trusted, repository-authored Markdown. Raw HTML is not rendered
 * (react-markdown ignores it by default). Source citations written as
 * [[src:<library-id>|label]] become links to the library record.
 */
export function Markdown({ children }: { children: string }) {
  const text = children.replace(/\[\[src:([a-z0-9-]+)\|([^\]]+)\]\]/g, (_m, id: string, label: string) => `[${label}](/library/${id})`);
  return (
    <div className="prose-academic">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
}
