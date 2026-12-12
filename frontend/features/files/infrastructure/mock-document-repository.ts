import type { DocumentSummary } from "../../../domain/document";
import type { DocumentRepository } from "../repositories/document-repository";

// Sample documents; name, project and updated are interface message keys, so each language shows its own text.
const documents: DocumentSummary[] = [
  { id: "1", name: "个人知识与 Agent 平台.md", type: "Markdown", project: "个人 AI", version: 3, updated: "今天 14:32", size: "42 KB", status: "Ready" },
  { id: "2", name: "研究笔记——宇宙射线.pdf", type: "PDF", project: "研究", version: 2, updated: "昨天", size: "2.4 MB", status: "Ready" },
  { id: "3", name: "求职进度表.xlsx", type: "Excel", project: "求职", version: 1, updated: "8月28日", size: "18 KB", status: "Ready" },
  { id: "4", name: "日语练习.docx", type: "Word", project: "日语练习", version: 4, updated: "8月26日", size: "96 KB", status: "Ready" },
];

export const mockDocumentRepository: DocumentRepository = {
  async listDocuments() {
    return documents;
  },
};
