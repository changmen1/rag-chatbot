import { createStuffDocumentsChain } from "@langchain/classic/chains/combine_documents";
import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory";
import { Document } from '@langchain/core/documents';
import { StringOutputParser } from "@langchain/core/output_parsers";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { OllamaEmbeddings } from '@langchain/ollama';
import { ChatOpenAI } from '@langchain/openai';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IngestBodyDto } from "./dto/ingest.dto";
import { loadPdfAsDocuments } from "./helper/pdf.loader";

@Injectable()
export class ChatService {
    private llm!: ChatOpenAI;
    private embeddings!: OllamaEmbeddings;
    private vectorStore!: MemoryVectorStore;

    constructor(private readonly configService: ConfigService) { }

    async init(): Promise<void> {
        //大语言模型
        this.llm = new ChatOpenAI({
            model: 'openai/gpt-oss-20b:free',
            apiKey: this.configService.get<string>('OPENROUTER_API_KEY'),
            configuration: { baseURL: 'https://openrouter.ai/api/v1' },
            temperature: 0,
        });

        //通过 Ollama 生成嵌入向量
        this.embeddings = new OllamaEmbeddings({
            model: 'nomic-embed-text',
            baseUrl: 'http://localhost:11434',
        });

        // 向量存储
        this.vectorStore = new MemoryVectorStore(this.embeddings);
    }

    async handleFileUpload(files: Express.Multer.File[]) {
        if (!files || files.length === 0) {
            return {
                success: false,
                message: 'No files uploaded',
                chunksAdded: 0,
            };
        }

        const filePaths = files.map((file) => file.path);

        const result = await this.ingest({ pdfPaths: filePaths });

        return {
            ...result,
            uploadedFiles: files.map((f) => f.originalname),
        };
    }

    // 摄入
    async ingest(body: IngestBodyDto) {
        const textDocs: Document[] = (body.docs || []).map(
            (d) =>
                new Document({
                    pageContent: d.content,
                    metadata: { source: d.meta?.source ?? 'inline', ...d.meta },
                }),
        );
        const pdfDocs: Document[] = [];
        for (const p of body.pdfPaths || []) {
            const docs = await loadPdfAsDocuments(p);
            pdfDocs.push(...docs);
        }
        const allDocs = [...textDocs, ...pdfDocs];
        if (allDocs.length === 0) {
            return {
                success: false,
                message: '未提供任何文件 | 扫描版/图片版 PDF，没有可提取的文本层',
                chunksAdded: 0,
            };
        }
        const splitter = new RecursiveCharacterTextSplitter({
            // 块大小
            chunkSize: 1000,
            // 块重叠
            chunkOverlap: 150,
            // 分隔符
            separators: ['\n\n', '\n', ' ', ''],
        });
        const splitDocs = await splitter.splitDocuments(allDocs);
        await this.vectorStore.addDocuments(splitDocs);

        return {
            success: true,
            message: '已接收的文件',
            chunksAdded: splitDocs.length,
            documentsProcessed: allDocs.length,
            pdfsProcessed: (body.pdfPaths || []).length,
        };
    }

    // 问答
    async query(question: string) {
        if (!question?.trim()) {
            return {
                success: false,
                message: '问题不能为空',
                answer: '',
                sources: [],
            };
        }

        // 在矢量存储库中建立检索器 查找最相似的四个文档
        const retriever = this.vectorStore.asRetriever({
            k: 4,
            searchType: 'similarity',
        });

        const prompt = ChatPromptTemplate.fromMessages([
            [
                'system',
                '请严格根据所提供的上下文作答。如果不知道答案，请回答“不知道”。',
            ],
            ['human', 'Question:\n{question}\n\nContext:\n{context}'],
        ]);

        const ragChain = await createStuffDocumentsChain({
            llm: this.llm,
            prompt,
            outputParser: new StringOutputParser(),
        });

        const contextDocs = await retriever.invoke(question);

        if (contextDocs.length === 0) {
            return {
                success: false,
                answer: '暂无索引内容。请先导入文档。',
                sources: [],
                contextCount: 0,
            };
        }

        const answer = await ragChain.invoke({ question, context: contextDocs });

        const sources = Array.from(
            new Set(
                contextDocs.map((d) => d.metadata?.source).filter(Boolean) as string[],
            ),
        ).slice(0, 10);

        return {
            success: true,
            answer,
            sources,
            contextCount: contextDocs.length,
        };
    }
}
