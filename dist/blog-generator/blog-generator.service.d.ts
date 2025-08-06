import { ConfigService } from '@nestjs/config';
import { BlogPost, BlogGenerationRequest, BlogGenerationResponse } from '../interfaces/blog.interface';
import { EmailService } from '../email-service/email.service';
import { TopicResearchService } from '../topic-research/topic-research.service';
export declare class BlogGeneratorService {
    private configService;
    private emailService;
    private topicResearchService;
    private readonly logger;
    private llm;
    constructor(configService: ConfigService, emailService: EmailService, topicResearchService: TopicResearchService);
    generateBlogPost(request: BlogGenerationRequest): Promise<BlogGenerationResponse>;
    generateBlogPostAsDocx(request: BlogGenerationRequest): Promise<BlogGenerationResponse>;
    generateAndSaveBlog(request: BlogGenerationRequest): Promise<BlogGenerationResponse>;
    generateAndEmailBlog(request: BlogGenerationRequest): Promise<BlogGenerationResponse>;
    generateBlogFromTrendingTopic(): Promise<BlogGenerationResponse>;
    generateTrendingBlogs(count?: number): Promise<BlogPost[]>;
    private createBlogPrompt;
    private parseBlogResponse;
    private createDocxDocument;
    private createHtmlDocument;
    private calculateWordCount;
    private calculateReadingTime;
}
