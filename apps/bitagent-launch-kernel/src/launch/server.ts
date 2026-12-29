import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BitAgentConversation } from "./agent.js";
import { errorResult, LaunchKernelError } from "./errors.js";
import { createLaunchKernel } from "./factory.js";
import { buildDagCandidateTask, validateDagCandidate } from "./dagCandidate.js";
import { readDagRuntimeManifest } from "./dagRuntimeManifest.js";
import { appendDagFailureTrace, buildDagFailureTrace } from "./dagFailureTrace.js";
import {
  defaultDagProposalProvider,
  type DagProposalProvider
} from "./dagProposalProvider.js";
import type { BitAgentLaunchKernel } from "./kernel.js";
import {
  defaultReserveOperatorEvidencePaths,
  readReserveOperatorEvidence,
  type ReserveOperatorEvidencePaths
} from "./operatorEvidence.js";
import {
  defaultStarterOrderOperatorEvidencePaths,
  readStarterOrderOperatorEvidence,
  type StarterOrderOperatorEvidencePaths
} from "./starterOrderOperatorEvidence.js";
import {
  ReserveOperatorToolRegistry,
  reserveOperatorToolSchemas
} from "./operatorTools.js";
import { launchToolSchemas, LaunchToolRegistry } from "./tools.js";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const defaultUiDir = path.resolve(moduleDir, "..", "..", "launch-ui");
const defaultDagRuntimeManifestPath = path.resolve(
  moduleDir,
  "..",
  "..",
  "config",
  "bitagent-bonsai-dag-runtime.json"
);
const defaultDagFailureTracePath = path.resolve(
  moduleDir,
  "..",
  "..",
  ".runtime",
  "dag-failure-traces.jsonl"
);

const LOOPBACK_ORIGIN = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/;

async function readBody(request: http.IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk);
    size += buffer.length;
    if (size > 1_000_000) throw new LaunchKernelError("validation_error", "Request body is too large");
    chunks.push(buffer);
  }
  if (!chunks.length) return {};
  const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new LaunchKernelError("validation_error", "Request body must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

function isAllowedOrigin(origin: string | undefined, allowedOrigins: ReadonlySet<string>): boolean {
  if (!origin) return true;
  return allowedOrigins.has(origin) || LOOPBACK_ORIGIN.test(origin);
}

function writeJson(response: http.ServerResponse, status: number, body: unknown, origin?: string) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...(origin ? {
      "access-control-allow-origin": origin,
      vary: "origin",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,OPTIONS"
    } : {})
  });
  response.end(JSON.stringify(body, null, 2));
}

async function staticFile(response: http.ServerResponse, uiDir: string, pathname: string) {
  if (pathname.includes("\0")) return false;
  const relative = pathname === "/" || pathname === "/invite"
    ? "index.html"
    : pathname.replace(/^\/+/, "");
  const resolvedUiDir = path.resolve(uiDir);
  const target = path.resolve(resolvedUiDir, relative);
  const rel = path.relative(resolvedUiDir, target);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return false;
  }
  try {
    const content = await fs.readFile(target);
    const type = target.endsWith(".css")
      ? "text/css; charset=utf-8"
      : target.endsWith(".js")
        ? "text/javascript; charset=utf-8"
        : "text/html; charset=utf-8";
    response.writeHead(200, {
      "content-type": type,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    });
    response.end(content);
    return true;
  } catch {
    return false;
  }
}

export function createBitAgentServer(options: {
  uiDir?: string;
  kernel?: BitAgentLaunchKernel;
  allowedOrigins?: readonly string[];
  reserveOperatorEvidencePaths?: ReserveOperatorEvidencePaths;
  starterOrderOperatorEvidencePaths?: StarterOrderOperatorEvidencePaths;
  dagRuntimeManifestPath?: string;
  dagFailureTracePath?: string;
  dagProposalProvider?: DagProposalProvider;
} = {}) {
  const kernel = options.kernel || createLaunchKernel();
  const allowedOrigins = new Set(options.allowedOrigins || []);
  const conversation = new BitAgentConversation(kernel);
  const tools = new LaunchToolRegistry(kernel);
  const uiDir = options.uiDir || defaultUiDir;
  const evidencePaths = options.reserveOperatorEvidencePaths
    || defaultReserveOperatorEvidencePaths(path.resolve(moduleDir, "..", ".."));
  const starterOrderEvidencePaths = options.starterOrderOperatorEvidencePaths
    || defaultStarterOrderOperatorEvidencePaths(path.resolve(moduleDir, "..", ".."));
  const operatorTools = new ReserveOperatorToolRegistry(evidencePaths);
  const dagRuntimeManifestPath = options.dagRuntimeManifestPath || defaultDagRuntimeManifestPath;
  const dagFailureTracePath = options.dagFailureTracePath || defaultDagFailureTracePath;
  const dagProposalProvider = options.dagProposalProvider || defaultDagProposalProvider();
  const publicToolSchemas = { ...launchToolSchemas, ...reserveOperatorToolSchemas };

  const server = http.createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (!isAllowedOrigin(origin, allowedOrigins)) {
      return writeJson(response, 403, { error: { code: "origin_not_allowed", message: "Origin is not allowed" } });
    }
    const json = (res: http.ServerResponse, status: number, body: unknown) => writeJson(res, status, body, origin);
    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        ...(origin ? {
          "access-control-allow-origin": origin,
          vary: "origin",
          "access-control-allow-headers": "content-type",
          "access-control-allow-methods": "GET,POST,OPTIONS"
        } : {})
      });
      return response.end();
    }
    const url = new URL(request.url || "/", "http://localhost");
    try {
      if (request.method === "GET" && url.pathname === "/api/tools") {
        return json(response, 200, { tools: publicToolSchemas });
      }
      if (request.method === "GET" && url.pathname === "/api/operator/reserve-intake") {
        return json(response, 200, { data: await readReserveOperatorEvidence(evidencePaths) });
      }
      if (request.method === "GET" && url.pathname === "/api/operator/starter-order") {
        return json(response, 200, { data: await readStarterOrderOperatorEvidence(starterOrderEvidencePaths) });
      }
      if (request.method === "GET" && url.pathname === "/api/dag-runtime") {
        return json(response, 200, { runtime: await readDagRuntimeManifest(dagRuntimeManifestPath) });
      }
      if (request.method === "POST" && url.pathname === "/api/workflows") {
        const body = await readBody(request);
        const state = await kernel.start({
          workflowId: typeof body.workflowId === "string" ? body.workflowId : undefined,
          referralLink: typeof body.referralLink === "string" ? body.referralLink : undefined,
          intent: typeof body.intent === "string" ? body.intent as never : undefined,
          network: body.network === "bitcoin" ? "bitcoin" : "bitcoin-testnet4"
        });
        return json(response, 201, { state: await kernel.getPublic(state.id) });
      }
      const workflowMatch = url.pathname.match(/^\/api\/workflows\/([^/]+)$/);
      if (request.method === "GET" && workflowMatch) {
        return json(response, 200, { state: await kernel.getPublic(decodeURIComponent(workflowMatch[1])) });
      }
      const messageMatch = url.pathname.match(/^\/api\/workflows\/([^/]+)\/message$/);
      if (request.method === "POST" && messageMatch) {
        const body = await readBody(request);
        const workflowId = decodeURIComponent(messageMatch[1]);
        const plan = await conversation.plan(workflowId, String(body.message || ""));
        return json(response, 200, { plan, state: await kernel.getPublic(workflowId) });
      }
      const dagTaskMatch = url.pathname.match(/^\/api\/workflows\/([^/]+)\/dag-task$/);
      if (request.method === "POST" && dagTaskMatch) {
        const body = await readBody(request);
        const workflowId = decodeURIComponent(dagTaskMatch[1]);
        const message = String(body.message || "");
        const plan = await conversation.plan(workflowId, message, { persistIntent: false });
        const state = await kernel.getPublic(workflowId);
        const task = buildDagCandidateTask({ state, plan });
        return json(response, 200, {
          plan,
          task: task.packet,
          state,
          modelAuthority: "candidate_only"
        });
      }
      const dagCandidateMatch = url.pathname.match(/^\/api\/workflows\/([^/]+)\/dag-candidate$/);
      const dagProposeMatch = url.pathname.match(/^\/api\/workflows\/([^/]+)\/dag-propose$/);
      if (request.method === "POST" && dagProposeMatch) {
        const runtime = await readDagRuntimeManifest(dagRuntimeManifestPath);
        if (runtime.modelAvailable !== true) {
          throw new LaunchKernelError(
            "provider_unavailable",
            "Hermes/Bonsai DAG runtime has not passed its promotion gates"
          );
        }
        const body = await readBody(request);
        const workflowId = decodeURIComponent(dagProposeMatch[1]);
        const message = String(body.message || "");
        const plan = await conversation.plan(workflowId, message, { persistIntent: false });
        const state = await kernel.getPublic(workflowId);
        const task = buildDagCandidateTask({ state, plan });
        const proposal = await dagProposalProvider.propose(task.packet);
        const receipt = validateDagCandidate({ task, proposed: proposal.candidate });
        const failureTrace = receipt.ok ? undefined : buildDagFailureTrace({ task, receipt });
        if (failureTrace) await appendDagFailureTrace(dagFailureTracePath, failureTrace);
        return json(response, 200, {
          proposal,
          receipt,
          failureTrace,
          plan,
          state
        });
      }
      if (request.method === "POST" && dagCandidateMatch) {
        const body = await readBody(request);
        const workflowId = decodeURIComponent(dagCandidateMatch[1]);
        const message = String(body.message || "");
        const plan = await conversation.plan(workflowId, message, { persistIntent: false });
        const state = await kernel.getPublic(workflowId);
        const task = buildDagCandidateTask({ state, plan });
        const receipt = validateDagCandidate({ task, proposed: body.candidate });
        const failureTrace = receipt.ok ? undefined : buildDagFailureTrace({ task, receipt });
        if (failureTrace) await appendDagFailureTrace(dagFailureTracePath, failureTrace);
        return json(response, 200, {
          receipt,
          failureTrace,
          plan,
          state
        });
      }
      const toolMatch = url.pathname.match(/^\/api\/tools\/(.+)$/);
      if (request.method === "POST" && toolMatch) {
        const body = await readBody(request);
        const name = decodeURIComponent(toolMatch[1]);
        if (Object.hasOwn(reserveOperatorToolSchemas, name)) {
          return json(response, 200, { result: await operatorTools.call(name, body) });
        }
        const workflowId = String(body.workflowId || "");
        try {
          const result = await tools.call(name, body);
          return json(response, 200, {
            result: name === "bitagent.workflow.get" ? result : undefined,
            state: await kernel.getPublic(workflowId)
          });
        } catch (error) {
          const result = errorResult(error);
          let state: Awaited<ReturnType<BitAgentLaunchKernel["getPublic"]>> | undefined;
          try {
            state = workflowId ? await kernel.getPublic(workflowId) : undefined;
          } catch {
            state = undefined;
          }
          return json(response, result.code === "not_found" ? 404 : 400, { error: result, state });
        }
      }
      if (request.method === "GET" && await staticFile(response, uiDir, url.pathname)) return;
      json(response, 404, { error: { code: "not_found", message: "Route not found" } });
    } catch (error) {
      const result = errorResult(error);
      json(response, result.code === "not_found" ? 404 : 400, { error: result });
    }
  });
  server.once("close", () => {
    void dagProposalProvider.close?.();
  });
  return server;
}
