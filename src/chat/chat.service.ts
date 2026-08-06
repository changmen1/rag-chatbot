import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory";
import { OllamaEmbeddings } from '@langchain/ollama';
import { ChatOpenAI } from '@langchain/openai';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class ChatService {
    private llm!: ChatOpenAI;
    private embeddings!: OllamaEmbeddings;
    private vectorStore!: MemoryVectorStore;

    constructor(private readonly configService: ConfigService) { }

    async init(): Promise<void> {
        //大语言模型
        this.llm = new ChatOpenAI({
            model: 'google/gemma-4-31b-it:free',
            apiKey: this.configService.get<string>('OPENROUTER_API_KEY'),
            configuration: { baseURL: 'https://openrouter.ai/api/v1' },
            temperature: 0,
        });

        //通过 Ollama 生成嵌入向量
        this.embeddings = new OllamaEmbeddings({
            model: 'qwen2.5:0.5b',
            baseUrl: 'http://localhost:11434',
        });

        this.vectorStore = new MemoryVectorStore(this.embeddings);
    }

}
