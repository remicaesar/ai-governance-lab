/**
 * Models outside the provider SDKs (M2, coverage pack A; detection research
 * plan §6.1 item 2): model artefacts found by file name, Hugging Face Hub
 * model ids, `trust_remote_code=True`, deserialising model loads, and
 * training and inference calls of classical-ML and deep-learning libraries.
 *
 * Hostile input: nothing here opens, unpickles or loads a model. An artefact
 * is recognised from its path alone (`pathOnly`), so the scanner reports a
 * binary or oversized weight file it never reads as text; a load call is a
 * line of code that would deserialise a file if it ran, reported as a
 * supply-chain signal (OWASP LLM03).
 *
 * Categories. Since M3 (decision D7(a)) a Hub model id and the training and
 * inference calls are `model` findings, like the ML libraries themselves
 * (./packages.ts). What can run code while a model is loaded (an artefact
 * file, a deserialising load, remote code) stays `provider`, as in M2: the
 * significance table rates those through provider-new until M4 adds
 * ml-model-new and remote-code-model-new (the table is unchanged in M3).
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeLines, codeView } from "./comments";
import { JS_CODE, PY_CODE, base, hit, isConfig } from "./util";

/** Model artefact file names: [pattern on the base name, format, pickle-based]. */
const ARTIFACTS: [RegExp, string, boolean][] = [
  [/\.(?:pkl|pickle)$/i, "pickle", true],
  [/\.joblib$/i, "joblib (pickle-based)", true],
  [/\.(?:pt|pth)$/i, "PyTorch (pickle-based)", true],
  [/\.ckpt$/i, "checkpoint (often pickle-based)", true],
  [/^pytorch_model(?:-\d+-of-\d+)?\.bin$/i, "PyTorch weights (pickle-based)", true],
  [/\.safetensors$/i, "safetensors weights", false],
  [/\.gguf$/i, "GGUF weights", false],
  [/\.ggml$/i, "GGML weights", false],
  [/\.onnx$/i, "ONNX model", false],
  [/\.keras$/i, "Keras model", false],
  [/\.tflite$/i, "TensorFlow Lite model", false],
  [/\.mlmodel$/i, "Core ML model", false],
  [/^saved_model\.pb(?:txt)?$/i, "TensorFlow SavedModel", false],
  [/^tf_model\.h5$/i, "TensorFlow weights", false],
];
const artifactOf = (path: string) => ARTIFACTS.find(([re]) => re.test(base(path))) ?? null;
export const isModelArtifact = (path: string) => artifactOf(path) !== null;

function artifact(file: ScanFile): DetectorHit[] {
  const a = artifactOf(file.path);
  if (!a) return [];
  const [, format, pickled] = a;
  const evidence = `${base(file.path)} (${format}${pickled ? "; loading it can run code" : ""})`;
  // A .pkl may hold any Python object, not only a model.
  return [hit(file, { category: "provider", subject: "model-artifact", line: 1, evidence, confidence: /\.(?:pkl|pickle)$/i.test(file.path) ? "medium" : "high" })];
}

/** ML libraries whose import marks a Python file as ML code. */
const ML_IMPORT = /^\s*(?:from|import)\s+(?:sklearn|xgboost|lightgbm|catboost|statsmodels|torch|torchvision|tensorflow|keras|tf_keras|jax|flax|onnxruntime|sentence_transformers|transformers|peft|trl|diffusers|lightning|pytorch_lightning)\b/;
/** A file name with a model-artefact extension inside a string literal. */
const ARTIFACT_STRING = /["'][^"'\n]*\.(?:joblib|pkl|pickle|pt|pth|ckpt|onnx|safetensors|gguf|keras|h5)["']/i;
/** Whether a Python file shows ML evidence: an ML library import, a model file named in a string, or torch.load. */
export function mlEvidence(code: string[]): boolean {
  return code.some((l) => ML_IMPORT.test(l) || ARTIFACT_STRING.test(l) || /\btorch\.load\s*\(/.test(l));
}

/** A model's inference call (a predicted score or label). */
export const INFERENCE_CALL = /\.(?:predict_proba|predict_log_proba|decision_function|predict)\s*\(/;
const TRAINING_CALL = /\.(?:fit|partial_fit)\s*\(|\b\w*trainer\.train\s*\(|\b(?:xgb|xgboost|lgb|lightgbm|catboost)\.train\s*\(/i;

/** Training and inference calls, only in a Python file with ML evidence (otherwise a fit() or predict() method is anybody's). */
function usage(file: ScanFile): DetectorHit[] {
  const code = codeLines(file);
  if (!mlEvidence(code)) return [];
  const out: DetectorHit[] = [];
  code.forEach((line, i) => {
    if (INFERENCE_CALL.test(line)) out.push(hit(file, { category: "model", subject: "ml-inference", line: i + 1, basis: "inferred", confidence: "medium" }));
    if (TRAINING_CALL.test(line)) out.push(hit(file, { category: "model", subject: "ml-training", line: i + 1, basis: "inferred", confidence: "medium" }));
  });
  return out;
}

const LOAD_CALL = /\b(joblib|pickle|cPickle|_pickle|dill|cloudpickle|torch)\.loads?\s*\(/g;
const LOADER: Record<string, string> = { joblib: "joblib", pickle: "pickle", cPickle: "pickle", _pickle: "pickle", dill: "dill", cloudpickle: "cloudpickle", torch: "torch" };

/** Deserialising loads: torch.load anywhere; joblib, pickle, dill and cloudpickle loads in a file with ML evidence. */
function modelLoad(file: ScanFile): DetectorHit[] {
  const code = codeLines(file);
  const ml = mlEvidence(code);
  const out: DetectorHit[] = [];
  code.forEach((line, i) => {
    const seen = new Set<string>();
    for (const m of line.matchAll(LOAD_CALL)) {
      const lib = LOADER[m[1]];
      if (seen.has(lib) || (lib !== "torch" && !ml)) continue;
      seen.add(lib);
      out.push(hit(file, { category: "provider", subject: `model-load:${lib}`, line: i + 1 }));
    }
  });
  return out;
}

/** A Hugging Face Hub id: `org/name`, one slash, not a relative or absolute path or a file. */
const HUB_ID = /^[A-Za-z0-9][\w.-]{0,95}\/[A-Za-z0-9][\w.-]{0,95}$/;
const LOCAL_DIRS = new Set(["models", "model", "checkpoints", "checkpoint", "ckpt", "outputs", "output", "out", "weights", "data", "artifacts", "artefacts", "saved_models", "saved_model", "tmp", "temp", "runs", "cache", "local", "src", "assets", "resources", "exports", "export", "build", "dist"]);
const FILE_EXT = /\.(?:bin|pt|pth|ckpt|safetensors|gguf|onnx|json|txt|joblib|pkl|h5|keras|zip|tar|gz)$/i;
const isHubId = (s: string) => HUB_ID.test(s) && !LOCAL_DIRS.has(s.split("/")[0].toLowerCase()) && !FILE_EXT.test(s);

/** Calls that load a model from the Hub, and whether the model is their first or second positional argument. */
const HUB_CALL = /(?:\.from_pretrained|\bSentenceTransformer|\bCrossEncoder|\bhf_hub_download|\bsnapshot_download|\bInferenceClient|\b(pipeline))\s*\(/g;
const STR_OR_NAME = `(?:(["'\`])([^"'\`\\n]{1,200})\\1|([A-Za-z_]\\w*))`;
const FIRST_ARG = new RegExp(`^\\s*${STR_OR_NAME}\\s*[,)]`);
const SECOND_ARG = new RegExp(`^\\s*(["'\`])[^"'\`\\n]*\\1\\s*,\\s*${STR_OR_NAME}\\s*[,)]`);
const MODEL_KWARG = new RegExp(`\\b(?:model|repo_id|model_name_or_path|pretrained_model_name_or_path)\\s*=\\s*${STR_OR_NAME}`);

/** `NAME = "value"` (Python, JS/TS `const`/`let`/`var`, an optional type annotation), the whole line. */
const DEFINITION = /^\s*(?:export\s+)?(?:(?:const|let|var|final)\s+)?([A-Za-z_]\w*)\s*(?::\s*[\w.[\]| ]{1,80})?=\s*(["'`])([^"'`\n]{1,200})\2\s*;?\s*$/;

/** At most this many Hub loading calls are read per file, each over at most this many characters of arguments. */
const MAX_HUB_CALLS = 200;
const MAX_ARGS_CHARS = 1000;

/** The line (0-based) of `offset` in `text`, counted from `start`. */
const lineAt = (text: string, offset: number, start: number) => start + (text.slice(0, offset).match(/\n/g)?.length ?? 0);

/** The argument list of a call whose opening parenthesis ends just before `text`, up to its closing parenthesis (or the end of `text`), skipping string literals. */
export function argsOf(text: string): string {
  let depth = 1;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    if (c === '"' || c === "'" || c === "`") {
      const end = text.indexOf(c, k + 1);
      if (end < 0) return text;
      k = end;
    } else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") {
      if (--depth === 0) return text.slice(0, k);
    }
  }
  return text;
}

/**
 * Hub ids passed to from_pretrained, pipeline (`model=` or the second
 * argument), SentenceTransformer, CrossEncoder, hf_hub_download,
 * snapshot_download and InferenceClient, in Python and JS/TS. A name passed
 * instead of a string is resolved to the same file's `NAME = "org/name"`, and
 * the finding is put where the id is set, so a change of model is a change on
 * that line. Datasets (`load_dataset`) and pushes (`push_to_hub`) are not read.
 */
function hubModel(file: ScanFile): DetectorHit[] {
  const code = codeView(file).code;
  const out: DetectorHit[] = [];
  // Each `NAME = "string"` in the file, first one per name, read once (a call per line must not rescan the file).
  const defs = new Map<string, { id: string; line: number }>();
  code.forEach((l, i) => {
    const d = DEFINITION.exec(l);
    if (d && !defs.has(d[1])) defs.set(d[1], { id: d[3], line: i });
  });
  const definition = (name: string) => defs.get(name) ?? null;
  let calls = 0;
  code.forEach((line, i) => {
    for (const call of line.matchAll(HUB_CALL)) {
      // A real file loads a handful of models; a hostile one cannot make this pass slow.
      if (++calls > MAX_HUB_CALLS) return;
      const start = (call.index ?? 0) + call[0].length;
      const window = [line.slice(start), ...code.slice(i + 1, i + 4)].join("\n").slice(0, MAX_ARGS_CHARS);
      const args = `${argsOf(window)})`;
      let m: RegExpExecArray | null;
      let str: string | undefined;
      let name: string | undefined;
      if ((m = MODEL_KWARG.exec(args))) [str, name] = [m[2], m[3]];
      else if (call[1] && (m = SECOND_ARG.exec(args))) [str, name] = [m[3], m[4]];
      else if (!call[1] && (m = FIRST_ARG.exec(args))) [str, name] = [m[2], m[3]];
      else continue;
      let id = str;
      let at = str !== undefined ? lineAt(args, args.indexOf(str, m.index), i) : -1;
      if (id === undefined && name) {
        const d = definition(name);
        if (d) [id, at] = [d.id, d.line];
      }
      if (id !== undefined && isHubId(id)) out.push(hit(file, { category: "model", subject: `model:${id.toLowerCase()}`, line: at + 1 }));
    }
  });
  return out;
}

const REMOTE_CODE_PY = /\btrust_remote_code\s*=\s*True\b/;
const REMOTE_CODE_CONFIG = /\btrust_remote_code["']?\s*[:=]\s*["']?(?:true|True|TRUE)\b/;

/** `trust_remote_code=True`: loading a model also runs code shipped with it. */
function remoteCode(file: ScanFile): DetectorHit[] {
  const re = isConfig(file.path) ? REMOTE_CODE_CONFIG : REMOTE_CODE_PY;
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    if (re.test(line)) out.push(hit(file, { category: "provider", subject: "trust-remote-code", line: i + 1 }));
  });
  return out;
}

export const mlDetectors: Detector[] = [
  { id: "ml.artifact", version: "1", categories: ["provider"], pathOnly: true, matches: isModelArtifact, detect: artifact },
  { id: "ml.hub-model", version: "2", categories: ["model"], matches: (p) => PY_CODE.test(p) || JS_CODE.test(p), detect: hubModel },
  { id: "ml.remote-code", version: "1", categories: ["provider"], matches: (p) => PY_CODE.test(p) || isConfig(p), detect: remoteCode },
  { id: "ml.model-load", version: "1", categories: ["provider"], matches: (p) => PY_CODE.test(p), detect: modelLoad },
  { id: "ml.usage", version: "2", categories: ["model"], matches: (p) => PY_CODE.test(p), detect: usage },
];
