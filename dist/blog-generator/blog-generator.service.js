"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var BlogGeneratorService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogGeneratorService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const openai_1 = require("@langchain/openai");
const ollama_1 = require("@langchain/ollama");
const groq_1 = require("@langchain/groq");
const docx_1 = require("docx");
const fs = require("fs");
const path = require("path");
const email_service_1 = require("../email-service/email.service");
const topic_research_service_1 = require("../topic-research/topic-research.service");
let BlogGeneratorService = BlogGeneratorService_1 = class BlogGeneratorService {
    configService;
    emailService;
    topicResearchService;
    logger = new common_1.Logger(BlogGeneratorService_1.name);
    llm;
    constructor(configService, emailService, topicResearchService) {
        this.configService = configService;
        this.emailService = emailService;
        this.topicResearchService = topicResearchService;
        const provider = this.configService.get('llm.provider') || 'groq';
        const model = this.configService.get('llm.model') || 'llama-3.1-8b-instant';
        const baseUrl = this.configService.get('llm.baseUrl');
        const apiKey = this.configService.get('llm.apiKey');
        if (provider === 'groq') {
            this.llm = new groq_1.ChatGroq({
                apiKey,
                model,
                temperature: 0.7,
            });
            this.logger.log(`Initialized GROQ LLM with model: ${model}`);
        }
        else if (provider === 'ollama') {
            this.llm = new ollama_1.ChatOllama({
                model,
                baseUrl: baseUrl || 'http://localhost:11434',
                temperature: 0.7,
            });
            this.logger.log(`Initialized Ollama LLM with model: ${model}`);
        }
        else if (provider === 'openai') {
            this.llm = new openai_1.ChatOpenAI({
                openAIApiKey: apiKey,
                modelName: model,
                temperature: 0.7,
            });
            this.logger.log(`Initialized OpenAI LLM with model: ${model}`);
        }
        else {
            throw new Error(`Unsupported LLM provider: ${provider}`);
        }
    }
    async generateBlogPost(request) {
        const startTime = Date.now();
        try {
            this.logger.log(`Generating blog post for topic: ${request.topic}`);
            const prompt = this.createBlogPrompt(request);
            const response = await this.llm.invoke(prompt);
            this.logger.debug('Raw LLM response:', response.content);
            const blogPost = this.parseBlogResponse(response.content, request);
            const generationTime = Date.now() - startTime;
            this.logger.log(`Blog post generated successfully in ${generationTime}ms`);
            return {
                success: true,
                blogPost,
                generationTime,
            };
        }
        catch (error) {
            this.logger.error('Error generating blog post:', error.message);
            return {
                success: false,
                error: error.message,
                generationTime: Date.now() - startTime,
            };
        }
    }
    async generateBlogPostAsDocx(request) {
        const result = await this.generateBlogPost(request);
        if (result.success && result.blogPost) {
            try {
                const docxBuffer = await this.createDocxDocument(result.blogPost);
                const htmlBuffer = await this.createHtmlDocument(result.blogPost);
                result.blogPost.docxBuffer = docxBuffer;
                result.blogPost.htmlBuffer = htmlBuffer;
                this.logger.log('DOCX and HTML documents created successfully');
            }
            catch (error) {
                this.logger.error('Error creating documents:', error.message);
                result.success = false;
                result.error = `Failed to create documents: ${error.message}`;
            }
        }
        return result;
    }
    async generateAndSaveBlog(request) {
        const result = await this.generateBlogPost(request);
        if (result.success && result.blogPost) {
            try {
                const filename = `${result.blogPost.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.json`;
                const filepath = path.join(process.cwd(), 'blogs', filename);
                const blogsDir = path.dirname(filepath);
                if (!fs.existsSync(blogsDir)) {
                    fs.mkdirSync(blogsDir, { recursive: true });
                }
                fs.writeFileSync(filepath, JSON.stringify(result.blogPost, null, 2));
                this.logger.log(`Blog saved to: ${filepath}`);
            }
            catch (error) {
                this.logger.error('Error saving blog:', error.message);
                result.success = false;
                result.error = `Failed to save blog: ${error.message}`;
            }
        }
        return result;
    }
    async generateAndEmailBlog(request) {
        const result = await this.generateBlogPostAsDocx(request);
        if (result.success && result.blogPost) {
            const emailSent = await this.emailService.sendBlogToMarketingTeam(result.blogPost);
            if (!emailSent) {
                result.success = false;
                result.error = 'Blog generated but failed to send email';
            }
            else {
                this.logger.log('Blog generated and emailed successfully with DOCX attachment');
            }
        }
        return result;
    }
    async generateBlogFromTrendingTopic() {
        try {
            this.logger.log('Getting random trending topic for blog generation...');
            const trendingTopic = await this.topicResearchService.getRandomTrendingTopic();
            this.logger.log(`Selected trending topic: ${trendingTopic.title}`);
            const request = {
                topic: trendingTopic.title,
                keywords: trendingTopic.keywords,
                targetWordCount: 1200,
                tone: 'professional',
                includeRegulatoryInfo: true,
            };
            return await this.generateBlogPost(request);
        }
        catch (error) {
            this.logger.error('Error generating blog from trending topic:', error.message);
            return {
                success: false,
                error: error.message,
                generationTime: 0,
            };
        }
    }
    async generateTrendingBlogs(count = 3) {
        const blogs = [];
        for (let i = 0; i < count; i++) {
            const result = await this.generateBlogFromTrendingTopic();
            if (result.success && result.blogPost) {
                blogs.push(result.blogPost);
            }
        }
        return blogs;
    }
    createBlogPrompt(request) {
        const topics = this.configService.get('blog.topics') || [];
        const allKeywords = this.configService.get('blog.seoKeywords') || [];
        const internalLinks = this.configService.get('blog.internalLinks') || [];
        const downloadableResources = this.configService.get('blog.downloadableResources') || [];
        const relevantLinks = internalLinks.filter(link => request.keywords?.some(keyword => link.text.toLowerCase().includes(keyword.toLowerCase()))).slice(0, 3);
        const relevantResources = downloadableResources.filter(resource => request.keywords?.some(keyword => resource.toLowerCase().includes(keyword.toLowerCase()))).slice(0, 2);
        const prompt = `Generate a professional software development blog post about: ${request.topic}

Write a comprehensive blog post that focuses on a specific software development problem and its solution using AI, modern development techniques, or other technology solutions.

Structure the blog with:

1. Start with <h1> for the main title
2. Write an introduction that identifies the specific problem in software development
3. Create 3-4 main sections with <h2> headings covering:
   - The problem/challenge in detail
   - Current solutions and their limitations
   - Modern technology solutions (AI, APIs, automation, etc.)
   - Implementation strategies and best practices
4. Include subsections with <h3> headings where needed
5. Use <ul><li> for bullet points
6. Use <strong> for important terms
7. Include internal links naturally in the content
8. End with a conclusion and call-to-action
9. Add an "Additional Resources for Healthcare Tech Teams" section at the end

IMPORTANT: The content must start with <h1>Main Title</h1> followed by the introduction paragraph.

Available internal links to include: ${relevantLinks.map(l => `${l.text} (${l.url})`).join(', ')}
Available resources to mention: ${relevantResources.join(', ')}

Keywords to include: ${request.keywords?.join(', ') || 'healthcare technology, AI, compliance'}

Target word count: ${request.targetWordCount || 1200}

IMPORTANT: At the end of the blog, include this exact section:
<h2>Additional Resources for Healthcare Tech Teams</h2>
<p>Ready to take your healthcare software development to the next level? Explore these comprehensive resources:</p>
<ul>
<li><a href="https://technologyrivers.com/the-ultimate-checklist-for-software-development/">The Ultimate Checklist for Software Development</a> - Essential guidelines for successful software projects</li>
<li><a href="https://technologyrivers.com/blog/7-steps-to-developing-a-hipaa-compliant-healthcare-app/">7 Steps to Developing a HIPAA-Compliant Healthcare App</a> - Step-by-step guide for compliance</li>
<li><a href="https://technologyrivers.com/blog/top-hipaa-compliant-cloud-hosting-for-startup-and-enterprise/">Top HIPAA Compliant Cloud Hosting for Startup and Enterprise</a> - Secure hosting solutions</li>
</ul>
<p>Need expert guidance for your healthcare software project? <a href="https://technologyrivers.com/contact-us/">Contact our team</a> for a complimentary consultation.</p>

Return ONLY a valid JSON object:
{
  "title": "Professional title about ${request.topic}",
  "summary": "2-3 sentence summary",
  "content": "Full HTML content with proper structure including <h1>, <h2>, <h3>, <p>, <ul><li> tags and the Additional Resources section at the end",
  "topic": "${request.topic}",
  "keywords": ${JSON.stringify(request.keywords || ['healthcare', 'compliance'])},
  "wordCount": ${request.targetWordCount || 1200},
  "readingTime": ${Math.ceil((request.targetWordCount || 1200) / 200)},
  "status": "draft",
  "createdAt": "2024-01-01T00:00:00.000Z"
}`;
        return prompt;
    }
    parseBlogResponse(response, request) {
        try {
            let jsonMatch = response.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                throw new Error('No JSON found in response');
            }
            let jsonStr = jsonMatch[0];
            jsonStr = jsonStr.replace(/```json\s*/g, '').replace(/```\s*$/g, '');
            const parsed = JSON.parse(jsonStr);
            if (!parsed.title || !parsed.content) {
                throw new Error('Missing required fields in parsed response');
            }
            return {
                title: parsed.title,
                summary: parsed.summary || 'Generated blog post summary',
                content: parsed.content,
                topic: parsed.topic || request.topic,
                keywords: parsed.keywords || request.keywords || [],
                wordCount: parsed.wordCount || this.calculateWordCount(parsed.content),
                readingTime: parsed.readingTime || this.calculateReadingTime(parsed.content),
                status: 'draft',
                createdAt: new Date(),
            };
        }
        catch (error) {
            this.logger.error('Failed to parse blog response:', error.message);
            return {
                title: `Blog Post: ${request.topic}`,
                summary: 'Generated blog post about healthcare technology and compliance.',
                content: `<h1>${request.topic}</h1><p>This is a generated blog post about ${request.topic.toLowerCase()}.</p>`,
                topic: request.topic,
                keywords: request.keywords || [],
                wordCount: 100,
                readingTime: 1,
                status: 'draft',
                createdAt: new Date(),
            };
        }
    }
    async createDocxDocument(blogPost) {
        const content = blogPost.content;
        const children = [];
        children.push(new docx_1.Paragraph({
            text: blogPost.title,
            heading: docx_1.HeadingLevel.HEADING_1,
            alignment: docx_1.AlignmentType.CENTER,
        }));
        children.push(new docx_1.Paragraph({
            text: blogPost.summary,
            spacing: { after: 400 },
        }));
        children.push(new docx_1.Paragraph({
            text: `Topic: ${blogPost.topic}`,
            spacing: { after: 200 },
        }));
        children.push(new docx_1.Paragraph({
            text: `Keywords: ${blogPost.keywords.join(', ')}`,
            spacing: { after: 400 },
        }));
        const htmlContent = content.replace(/<h1>.*?<\/h1>/g, '');
        const sections = htmlContent.split(/<h[23]>/);
        for (let i = 1; i < sections.length; i++) {
            const section = sections[i];
            const lines = section.split('\n');
            let currentText = '';
            let isInList = false;
            for (const line of lines) {
                if (line.includes('<h2>')) {
                    const headingText = line.replace(/<h2>(.*?)<\/h2>/, '$1');
                    children.push(new docx_1.Paragraph({
                        text: headingText,
                        heading: docx_1.HeadingLevel.HEADING_2,
                        spacing: { before: 400, after: 200 },
                    }));
                }
                else if (line.includes('<h3>')) {
                    const headingText = line.replace(/<h3>(.*?)<\/h3>/, '$1');
                    children.push(new docx_1.Paragraph({
                        text: headingText,
                        heading: docx_1.HeadingLevel.HEADING_3,
                        spacing: { before: 300, after: 200 },
                    }));
                }
                else if (line.includes('<ul>')) {
                    isInList = true;
                }
                else if (line.includes('</ul>')) {
                    isInList = false;
                }
                else if (line.includes('<li>') && isInList) {
                    const listText = line.replace(/<li>(.*?)<\/li>/, '$1').replace(/<strong>(.*?)<\/strong>/g, '$1');
                    children.push(new docx_1.Paragraph({
                        text: `• ${listText}`,
                        spacing: { before: 100, after: 100 },
                    }));
                }
                else if (line.includes('<p>')) {
                    const paragraphText = line.replace(/<p>(.*?)<\/p>/, '$1').replace(/<strong>(.*?)<\/strong>/g, '$1');
                    if (paragraphText.trim()) {
                        children.push(new docx_1.Paragraph({
                            text: paragraphText,
                            spacing: { before: 200, after: 200 },
                        }));
                    }
                }
            }
        }
        const doc = new docx_1.Document({
            sections: [
                {
                    properties: {},
                    children: children,
                },
            ],
        });
        return await docx_1.Packer.toBuffer(doc);
    }
    async createHtmlDocument(blogPost) {
        const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${blogPost.title}</title>
    <style>
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            line-height: 1.6;
            color: #333;
            max-width: 800px;
            margin: 0 auto;
            padding: 20px;
            background-color: #f9f9f9;
        }
        .container {
            background-color: white;
            padding: 40px;
            border-radius: 8px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        h1 {
            color: #2c3e50;
            text-align: center;
            border-bottom: 3px solid #3498db;
            padding-bottom: 10px;
            margin-bottom: 30px;
        }
        h2 {
            color: #34495e;
            margin-top: 30px;
            margin-bottom: 15px;
            border-left: 4px solid #3498db;
            padding-left: 15px;
        }
        h3 {
            color: #2c3e50;
            margin-top: 25px;
            margin-bottom: 10px;
        }
        p {
            margin-bottom: 15px;
            text-align: justify;
        }
        ul {
            margin-bottom: 15px;
            padding-left: 20px;
        }
        li {
            margin-bottom: 8px;
        }
        strong {
            color: #2c3e50;
        }
        a {
            color: #3498db;
            text-decoration: none;
        }
        a:hover {
            text-decoration: underline;
        }
        .metadata {
            background-color: #ecf0f1;
            padding: 15px;
            border-radius: 5px;
            margin: 20px 0;
            font-size: 14px;
        }
        .keywords {
            color: #3498db;
            font-weight: bold;
        }
        code {
            background-color: #f8f9fa;
            padding: 2px 4px;
            border-radius: 3px;
            font-family: 'Courier New', monospace;
        }
        pre {
            background-color: #f8f9fa;
            padding: 15px;
            border-radius: 5px;
            overflow-x: auto;
            border-left: 4px solid #3498db;
        }
        .footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 1px solid #ddd;
            text-align: center;
            color: #666;
            font-size: 14px;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>${blogPost.title}</h1>
        
        <div class="metadata">
            <p><strong>Summary:</strong> ${blogPost.summary}</p>
            <p><strong>Topic:</strong> ${blogPost.topic}</p>
            <p><strong>Keywords:</strong> <span class="keywords">${blogPost.keywords.join(', ')}</span></p>
            <p><strong>Word Count:</strong> ${blogPost.wordCount} | <strong>Reading Time:</strong> ${blogPost.readingTime} minutes</p>
        </div>
        
        ${blogPost.content}
        
        <div class="footer">
            <p>Generated by AutoBlog AI on ${blogPost.createdAt.toLocaleDateString()}</p>
        </div>
    </div>
</body>
</html>`;
        return Buffer.from(htmlContent, 'utf-8');
    }
    calculateWordCount(content) {
        return content.replace(/<[^>]*>/g, '').split(/\s+/).length;
    }
    calculateReadingTime(content) {
        const wordCount = this.calculateWordCount(content);
        return Math.ceil(wordCount / 200);
    }
};
exports.BlogGeneratorService = BlogGeneratorService;
exports.BlogGeneratorService = BlogGeneratorService = BlogGeneratorService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService,
        email_service_1.EmailService,
        topic_research_service_1.TopicResearchService])
], BlogGeneratorService);
//# sourceMappingURL=blog-generator.service.js.map