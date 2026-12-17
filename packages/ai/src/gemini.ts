import { profile } from "@jobpilot/contracts";
import { GoogleGenAI, type GenerateContentResponse } from "@google/genai";
import { z } from "zod";
import { analysisSchema, citedAnswer, selection } from "./prompts.js";
export const dimensions = 768;
export const embedding = "gemini-embedding-2";
export const generation = z.enum(["gemini-3.5-flash-lite", "gemini-3.8-flash"]);
export type Request = {
  model: string;
  system: string;
  input: string;
  signal: AbortSignal;
  stream: boolean;
  analysis?: boolean;
  cited?: boolean;
  resume?: boolean;
};
export type Reply = {
  model: string;
  value: unknown;
  inputTokens: number | null;
  outputTokens: number | null;
};
export interface Provider {
  generate(request: Request): Promise<Reply>;
  embed(request: Request): Promise<Reply>;
}
export class Gemini implements Provider {
  private client: GoogleGenAI;
  constructor(key: string) {
    this.client = new GoogleGenAI({
      apiKey: z.string().min(1).parse(key),
      vertexai: false,
      httpOptions: { retryOptions: { attempts: 1 }, timeout: 30000 },
    });
  }
  async check(model: string) {
    if (model !== embedding) generation.parse(model);
    const m = await this.client.models.get({ model });
    if (
      m.name !== "models/" + model ||
      !m.supportedActions?.includes(
        model === embedding ? "embedContent" : "generateContent",
      )
    )
      throw Error("UNSUPPORTED_MODEL");
  }
  async generate(r: Request) {
    generation.parse(r.model);
    const args = {
      model: r.model,
      contents: r.input,
      config: {
        systemInstruction: r.system,
        abortSignal: r.signal,
        maxOutputTokens: r.resume || r.analysis ? 8192 : 1024,
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(
          r.analysis
            ? analysisSchema
            : r.cited
              ? citedAnswer
              : r.resume
                ? profile
                : selection,
          {
            target: "openapi-3.0",
          },
        ),
        tools: [],
      },
    };
    let text = "",
      last: GenerateContentResponse | undefined;
    function receive(chunk: GenerateContentResponse) {
      if (chunk.modelVersion && chunk.modelVersion !== r.model)
        throw Error("MODEL_MISMATCH");
      text += chunk.text ?? "";
      if (text.length > 64000) throw Error("INVALID_OUTPUT");
      last = chunk;
    }
    if (r.stream) {
      for await (const chunk of await this.client.models.generateContentStream(
        args,
      ))
        receive(chunk);
    } else receive(await this.client.models.generateContent(args));
    if (
      last?.modelVersion !== r.model ||
      last.candidates?.[0]?.finishReason !== "STOP"
    )
      throw Error("INVALID_OUTPUT");
    const usage = last.usageMetadata;
    const inputTokens = usage?.promptTokenCount ?? null;
    return {
      model: last.modelVersion,
      value: JSON.parse(text) as unknown,
      inputTokens,
      outputTokens:
        usage?.totalTokenCount != null && inputTokens != null
          ? usage.totalTokenCount - inputTokens
          : null,
    };
  }
  async embed(r: Request) {
    if (r.model !== embedding) throw Error("MODEL_MISMATCH");
    const result = await this.client.models.embedContent({
      model: r.model,
      contents: r.system + (r.system.endsWith(" ") ? "" : "\n") + r.input,
      config: { outputDimensionality: dimensions, abortSignal: r.signal },
    });
    return {
      model: r.model,
      value: result.embeddings?.[0]?.values,
      inputTokens: result.embeddings?.[0]?.statistics?.tokenCount ?? null,
      outputTokens: 0,
    };
  }
}
