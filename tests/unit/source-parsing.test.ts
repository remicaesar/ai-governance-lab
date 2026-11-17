import { describe, expect, it } from "vitest";
import { detectBlock } from "@/lib/sources/blockpage";
import { lineDiff } from "@/lib/sources/diff";
import { extractProvision } from "@/lib/sources/excerpt";
import { fieldsToText, htmlToText, legislationXmlToText, pickFields, sha256, stripPageNoise } from "@/lib/sources/normalise";
import { pageItemsToText, pdfToText } from "@/lib/sources/pdf";
import { FEDERAL_REGISTER_FIELDS } from "@/lib/sources/fetchers";
import { fixture, makePdf } from "./source-fixtures";

describe("block-page detection", () => {
  it("classifies the recorded Federal Register 'Request Access' page (HTTP 200) as blocked", () => {
    const v = detectBlock({ status: 200, body: fixture("federal-register-request-access.html"), contentType: "text/html; charset=utf-8" });
    expect(v.blocked).toBe(true);
    if (v.blocked) expect(v.reason).toMatch(/Request Access/);
  });
  it("classifies the recorded UNESCO 'Request Rejected' page as blocked", () => {
    expect(detectBlock({ status: 200, body: fixture("unesco-request-rejected.html"), contentType: "text/html" }).blocked).toBe(true);
  });
  it("classifies an empty 202, a 403 challenge and a 'Just a moment' page as blocked", () => {
    expect(detectBlock({ status: 202, body: "", contentType: "text/html" }).blocked).toBe(true);
    expect(detectBlock({ status: 403, body: "<html>nope</html>", contentType: "text/html" }).blocked).toBe(true);
    expect(detectBlock({ status: 200, body: "<html><head><title>Just a moment...</title></head><body></body></html>", contentType: "text/html" }).blocked).toBe(true);
    expect(detectBlock({ status: 200, body: "<html><head><title>Attention Required! | Cloudflare</title></head></html>", contentType: "text/html" }).blocked).toBe(true);
  });
  it("does not flag real documents: the API JSON, or a long page that merely mentions 'access denied'", () => {
    expect(detectBlock({ status: 200, body: fixture("federal-register-2025-02172.json"), contentType: "application/json" }).blocked).toBe(false);
    const longPage = `<html><head><title>Guidance on access requests</title></head><body>${"<p>Where access denied decisions are appealed, the controller must explain.</p>".repeat(800)}</body></html>`;
    expect(detectBlock({ status: 200, body: longPage, contentType: "text/html" }).blocked).toBe(false);
  });
});

describe("normalisation and provision excerpts", () => {
  const oj = htmlToText(fixture("celex-32024R1689-excerpt.xhtml"));

  it("turns OJ XHTML into one block per line, with article headings on their own line", () => {
    expect(oj.split("\n")).toContain("Article 113");
    expect(oj.split("\n")).toContain("ANNEX III");
    expect(oj).not.toMatch(/<[a-z]/i);
  });

  it("locates Art. 113 and stops at the end of the enacting terms", () => {
    const ex = extractProvision(oj, "Art. 113")!;
    expect(ex.exact).toBe(true);
    expect(ex.text.split("\n")[0]).toBe("Article 113");
    expect(ex.text).toMatch(/2 August 2026/);
    expect(ex.text).not.toMatch(/ANNEX III/);
  });

  it("narrows to an annex point and a lettered sub-point", () => {
    const ex = extractProvision(oj, "Annex III point 5(b)")!;
    expect(ex.exact).toBe(true);
    expect(ex.text).toMatch(/creditworthiness/);
    expect(ex.text).not.toMatch(/life and health insurance/);
  });

  it("keeps a wider excerpt, marked inexact, when a component is missing, and returns null for an unknown container or a qualified reference", () => {
    const ex = extractProvision(oj, "Art. 113(9)")!;
    expect(ex.exact).toBe(false);
    expect(ex.located).toBe("Art. 113");
    expect(extractProvision(oj, "Art. 7")).toBeNull();
    expect(extractProvision(oj, "AI Act Art. 113")).toBeNull();
  });

  it("does not end an amending act's Article 1 at an unquoted inserted article ('Article 75b')", () => {
    const text = ["Article 1", "Amendments", "(38)", "the following Articles are inserted:", "‘Article 75a", "text a", "Article 75b", "text b’", "(39)", "Article 111 is amended", "(40)", "Article 113 is amended", "Article 2", "Entry into force"].join("\n");
    const ex = extractProvision(text, "Art. 1(40)")!;
    expect(ex.exact).toBe(true);
    expect(ex.text).toBe("(40)\nArticle 113 is amended");
    expect(extractProvision(text, "Art. 1(39)")!.text).toBe("(39)\nArticle 111 is amended");
  });

  it("reads Turkish article headings (MADDE n –) and paragraphs", () => {
    const text = ["MADDE 4 –", "(1) Kişisel veriler ancak bu Kanunda öngörülen usul ve esaslara uygun olarak işlenebilir.", "(2) Kişisel verilerin işlenmesinde aşağıdaki ilkelere uyulması zorunludur:", "MADDE 5 –", "(1) Başka madde."].join("\n");
    expect(extractProvision(text, "Art. 4(2)")!.text).toMatch(/^\(2\) Kişisel verilerin işlenmesinde/);
    expect(extractProvision(text, "Art. 4")!.text).not.toMatch(/Başka madde/);
  });

  it("locates a section of the Federal Register full text after page markers are stripped", () => {
    const text = stripPageNoise(htmlToText(fixture("federal-register-2025-02172.txt")));
    expect(text).not.toMatch(/\[\[Page \d+\]\]/);
    const ex = extractProvision(text, "Sec. 2")!;
    expect(ex.text).toMatch(/^Sec\. 2\. Policy/);
    expect(ex.text).not.toMatch(/Sec\. 3\./);
  });

  it("hashes only the stable Federal Register API fields (page views move between fetches)", () => {
    const doc = JSON.parse(fixture("federal-register-2025-02172.json"));
    const a = fieldsToText(pickFields(doc, FEDERAL_REGISTER_FIELDS));
    const b = fieldsToText(pickFields({ ...doc, page_views: { count: 1, last_updated: "x" } }, FEDERAL_REGISTER_FIELDS));
    expect(a).toBe(b);
    expect(a).toMatch(/Removing Barriers to American Leadership/);
  });

  it("reads legislation.gov.uk XML without its metadata block", () => {
    const xml = `<Legislation><ukm:Metadata><dc:modified>2026-11-17</dc:modified></ukm:Metadata><Body><P1group><Title>Lawfulness</Title><P1><Pnumber>6</Pnumber><P1para><Text>Processing is lawful <Emphasis>only</Emphasis> if…</Text></P1para></P1></P1group></Body></Legislation>`;
    const text = legislationXmlToText(xml);
    expect(text).not.toMatch(/2026-11-17/);
    expect(text).toMatch(/Processing is lawful only if…/);
  });
});

describe("PDF text", () => {
  it("drops footer page numbers by position and by line, so pagination does not move the hash", async () => {
    const a = await pdfToText(new Uint8Array(makePdf([{ lines: ["MADDE 1 - Amac", "(1) Bu Kanunun amaci"], footer: "1" }, { lines: ["MADDE 2 - Kapsam", "(1) Bu Kanun hukumleri"], footer: "2" }])));
    const b = await pdfToText(new Uint8Array(makePdf([{ lines: ["MADDE 1 - Amac", "(1) Bu Kanunun amaci"], footer: "Page 1 of 2" }, { lines: ["MADDE 2 - Kapsam", "(1) Bu Kanun hukumleri"], footer: "Page 2 of 2" }])));
    expect(a.pages).toBe(2);
    expect(a.text).toBe("MADDE 1 - Amac\n(1) Bu Kanunun amaci\nMADDE 2 - Kapsam\n(1) Bu Kanun hukumleri");
    expect(sha256(a.text)).toBe(sha256(b.text));
  });
  it("keeps numbers that are text, not margin furniture", () => {
    const text = pageItemsToText([{ str: "Article", transform: [1, 0, 0, 1, 72, 400] }, { str: " 12", transform: [1, 0, 0, 1, 110, 400], hasEOL: true }, { str: "7", transform: [1, 0, 0, 1, 72, 380] }], 800);
    expect(text).toBe("Article 12\n7");
  });
});

describe("line diff", () => {
  it("reports what changed with context", () => {
    const d = lineDiff("a\nb\nc\nd\ne", "a\nb\nC\nd\ne");
    expect(d).toMatchObject({ added: 1, removed: 1, truncated: false });
    expect(d.unified).toContain("-c\n+C");
    expect(d.summary).toMatch(/1 line\(s\) removed, 1 added/);
  });
  it("handles insertions at the ends and identical texts", () => {
    expect(lineDiff("a", "a").summary).toBe("no change");
    expect(lineDiff("a\nb", "z\na\nb\ny")).toMatchObject({ added: 2, removed: 0 });
  });
});
