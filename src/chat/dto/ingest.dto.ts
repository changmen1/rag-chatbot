import { Type } from 'class-transformer';
import {
    IsArray,
    IsObject,
    IsOptional,
    IsString,
    ValidateNested,
} from 'class-validator';

/**
 * 单个待导入文档
 */
class IngestDocDto {
    /**
     * 文档正文内容
     * RAG 会对该内容进行切分（Chunk）、向量化，并最终存入向量数据库。
     */
    @IsString()
    content!: string;

    /**
     * 文档元数据（可选）
     * 用于记录文档的来源、标题、作者、标签等附加信息，
     * 检索时可作为过滤条件或用于结果展示。
     */
    @IsOptional()
    @IsObject()
    meta?: Record<string, any>;
}

/**
 * 知识库导入请求参数
 */
export class IngestBodyDto {
    /**
     * 待导入的文本内容列表
     * 每个元素表示一篇需要写入知识库的文档。
     */
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => IngestDocDto)
    docs?: IngestDocDto[];

    /**
     * 待导入的 PDF 文件路径列表
     * 系统会读取对应 PDF，解析文本后进行切分、向量化并写入知识库。
     */
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    pdfPaths?: string[];
}