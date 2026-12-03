import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { diffFindings } from "@/lib/repo-scan/diff";
import { proposeCandidate, repoScanAnswers, type ReviewedFinding } from "@/lib/repo-scan/group";
import { detectFile, scanRepository } from "@/lib/repo-scan/scan";
import type { RawFinding } from "@/lib/repo-scan/types";

/**
 * Coverage pack A (detection research plan §6.1 item 2, milestone M2): Go and
 * Java manifests and imports, classical ML, Hugging Face model ids, raw HTTP
 * calls to model APIs, a wider model-id grammar, model artefacts found by name
 * and extension, and remote-code flags. Every fixture is fictional text; the
 * scanner reads it and never runs, installs or deserialises anything.
 */
const find = (p: string, text: string) => detectFile(p, text);
const subjects = (fs: RawFinding[]) => fs.map((f) => `${f.subject}@${f.lineStart}`);
const pick = (fs: RawFinding[], subject: string) => fs.filter((f) => f.subject === subject);
const one = (fs: RawFinding[], subject: string) => {
  const hits = pick(fs, subject);
  expect(hits.length, `findings for ${subject}: ${JSON.stringify(subjects(fs))}`).toBeGreaterThan(0);
  return hits[0];
};
const none = (fs: RawFinding[], subject: string | RegExp) => {
  const hits = fs.filter((f) => (typeof subject === "string" ? f.subject === subject : subject.test(f.subject)));
  expect(hits.map((f) => `${f.subject}@${f.lineStart}`), `unexpected findings for ${String(subject)}`).toEqual([]);
};

describe("Go manifests and imports", () => {
  it("reads go.mod require blocks and single requires, and skips indirect dependencies", () => {
    const text = [
      "module example.com/kestrel/delays",
      "",
      "go 1.23",
      "",
      "require github.com/openai/openai-go v1.8.0",
      "",
      "require (",
      "\tgithub.com/anthropics/anthropic-sdk-go v1.2.0",
      "\tgithub.com/jackc/pgx/v5 v5.7.6",
      "\tgithub.com/tmc/langchaingo v0.1.13",
      "\tgithub.com/sashabaranov/go-openai v1.40.0 // indirect",
      "\tgithub.com/aws/aws-sdk-go-v2/service/bedrockruntime v1.30.0",
      ")",
    ].join("\n");
    const fs = find("go.mod", text);
    expect(one(fs, "openai")).toMatchObject({ category: "provider", lineStart: 5, basis: "observed", detectorId: "manifests.go" });
    expect(one(fs, "anthropic")).toMatchObject({ category: "provider", lineStart: 8 });
    expect(one(fs, "langchaingo")).toMatchObject({ category: "framework", lineStart: 10 });
    expect(one(fs, "aws-bedrock")).toMatchObject({ category: "provider", lineStart: 12 });
    expect(pick(fs, "openai").map((f) => f.lineStart)).toEqual([5]);
    expect(fs).toHaveLength(4);
  });

  it("reads Go import blocks, aliased and single imports, by module prefix", () => {
    const text = [
      "package main",
      "",
      "import (",
      '\t"context"',
      '\t"github.com/anthropics/anthropic-sdk-go"',
      '\topt "github.com/anthropics/anthropic-sdk-go/option"',
      '\t_ "github.com/stripe/stripe-go/v82"',
      "\t// \"github.com/openai/openai-go\" (dropped)",
      ")",
      "",
      'import "google.golang.org/genai"',
      "",
      'var s = "import \\"github.com/openai/openai-go\\""',
    ].join("\n");
    const fs = find("cmd/explainer/main.go", text);
    expect(pick(fs, "anthropic").map((f) => f.lineStart)).toEqual([5, 6]);
    expect(one(fs, "anthropic")).toMatchObject({ category: "provider", detectorId: "imports.go", basis: "observed" });
    expect(one(fs, "payments:stripe")).toMatchObject({ category: "tool", lineStart: 7 });
    expect(one(fs, "google")).toMatchObject({ category: "provider", lineStart: 11 });
    none(fs, "openai");
  });
});

describe("Java and Kotlin manifests and imports", () => {
  it("reads Maven dependencies in either element order and ignores XML comments, the project and plugins", () => {
    const text = [
      "<project>",
      "  <groupId>com.example.lending</groupId>",
      "  <artifactId>anthropic-java</artifactId>",
      "  <dependencies>",
      "    <dependency>",
      "      <groupId>com.anthropic</groupId>",
      "      <artifactId>anthropic-java</artifactId>",
      "      <version>2.1.0</version>",
      "    </dependency>",
      "    <dependency>",
      "      <artifactId>langchain4j-open-ai</artifactId>",
      "      <groupId>dev.langchain4j</groupId>",
      "    </dependency>",
      "    <!--",
      "    <dependency>",
      "      <groupId>com.openai</groupId>",
      "      <artifactId>openai-java</artifactId>",
      "    </dependency>",
      "    -->",
      "    <dependency><groupId>ml.dmlc</groupId><artifactId>xgboost4j_2.12</artifactId></dependency>",
      "  </dependencies>",
      "</project>",
    ].join("\n");
    const fs = find("pom.xml", text);
    expect(pick(fs, "anthropic").map((f) => f.lineStart)).toEqual([7]);
    expect(one(fs, "anthropic")).toMatchObject({ category: "provider", detectorId: "manifests.java" });
    expect(one(fs, "langchain4j")).toMatchObject({ category: "framework", lineStart: 11 });
    expect(pick(fs, "openai").map((f) => f.lineStart)).toEqual([11]);
    expect(one(fs, "ml:xgboost")).toMatchObject({ category: "model", lineStart: 20 });
  });

  it("reads Gradle (Groovy and Kotlin DSL) coordinates and a version catalogue", () => {
    const groovy = find("build.gradle", "dependencies {\n    implementation 'com.openai:openai-java:2.0.0'\n    // implementation 'com.anthropic:anthropic-java:2.1.0'\n    testImplementation 'org.junit.jupiter:junit-jupiter:5.11.0'\n}\n");
    expect(one(groovy, "openai")).toMatchObject({ category: "provider", lineStart: 2, detectorId: "manifests.java" });
    none(groovy, "anthropic");
    const kts = find("app/build.gradle.kts", 'dependencies {\n    implementation("org.springframework.ai:spring-ai-starter-model-anthropic:1.1.0")\n    implementation(group = "software.amazon.awssdk", name = "bedrockruntime", version = "2.31.0")\n}\n');
    expect(one(kts, "spring-ai")).toMatchObject({ category: "framework", lineStart: 2 });
    expect(one(kts, "anthropic")).toMatchObject({ category: "provider", lineStart: 2 });
    expect(one(kts, "aws-bedrock")).toMatchObject({ lineStart: 3 });
    const catalogue = find("gradle/libs.versions.toml", '[libraries]\ngenai = { module = "com.google.genai:google-genai", version = "1.10.0" }\nonnx = { group = "com.microsoft.onnxruntime", name = "onnxruntime", version.ref = "onnx" }\n');
    expect(one(catalogue, "google")).toMatchObject({ lineStart: 2 });
    expect(one(catalogue, "ml:onnxruntime")).toMatchObject({ category: "model", lineStart: 3 });
  });

  it("reads suffixed Spring AI and LangChain4j Google model artifacts as the google provider beside their framework", () => {
    const kts = find("build.gradle.kts", 'dependencies {\n    implementation("org.springframework.ai:spring-ai-starter-model-google-genai-embedding:1.1.0")\n    implementation("dev.langchain4j:langchain4j-google-ai-gemini-spring-boot-starter:1.0.0-beta3")\n}\n');
    expect(subjects(kts).sort()).toEqual(["google@2", "google@3", "langchain4j@3", "spring-ai@2"]);
    expect(pick(kts, "google").every((f) => f.category === "provider" && f.detectorId === "manifests.java")).toBe(true);
  });

  it("reads Java and Kotlin imports, including integration packages that name a provider", () => {
    const java = find(
      "src/main/java/com/example/lending/Explainer.java",
      ["package com.example.lending;", "", "import com.anthropic.client.AnthropicClient;", "import static com.anthropic.models.messages.Model.CLAUDE_SONNET_4_5;", "import dev.langchain4j.model.openai.OpenAiChatModel;", "import java.util.List;", "// import com.openai.client.OpenAIClient;", "import ai.djl.inference.Predictor;"].join("\n"),
    );
    expect(pick(java, "anthropic").map((f) => f.lineStart)).toEqual([3, 4]);
    expect(one(java, "anthropic")).toMatchObject({ category: "provider", detectorId: "imports.java" });
    expect(one(java, "langchain4j")).toMatchObject({ category: "framework", lineStart: 5 });
    expect(pick(java, "openai").map((f) => f.lineStart)).toEqual([5]);
    expect(one(java, "ml:djl")).toMatchObject({ category: "model", lineStart: 8 });
    const kt = find("src/main/kotlin/Bot.kt", "package bot\n\nimport com.openai.client.okhttp.OpenAIOkHttpClient\n");
    expect(one(kt, "openai")).toMatchObject({ lineStart: 3, detectorId: "imports.java" });
  });
});

describe("Cargo, Gemfile, composer.json, conda environment.yml and setup.cfg manifests", () => {
  it("reads Cargo.toml dependency tables and per-crate tables, not the package itself, features or comments", () => {
    const fs = find(
      "Cargo.toml",
      ['[package]', 'name = "anthropic"', 'version = "0.1.0"', "", "[dependencies]", 'async-openai = "0.28"', 'serde = { version = "1", features = ["derive"] }', '# tch = "0.20"', 'linfa-logistic = "0.7"', "", "[features]", 'ort = []', "", "[dev-dependencies.candle-core]", 'version = "0.9"', "", "[target.'cfg(unix)'.dependencies]", 'anthropic = "0.0.8"'].join("\n"),
    );
    expect(subjects(fs)).toEqual(["openai@6", "ml:linfa@9", "ml:candle@14", "anthropic@18"]);
    expect(one(fs, "openai")).toMatchObject({ category: "provider", basis: "observed", detectorId: "manifests.rust" });
    none(find("Cargo.toml", '[dependencies]\nserde = "1"\ntokio = { version = "1" }\n'), /./);
  });

  it("reads Gemfile gem lines, not comments or other gems", () => {
    const fs = find("Gemfile", 'source "https://rubygems.org"\ngem "rails", "~> 8.0"\ngem "ruby-openai", "~> 7.0"\n# gem "anthropic"\ngem(\'langchainrb\')\n  gem "rumale"\n');
    expect(subjects(fs)).toEqual(["openai@3", "langchain@5", "ml:rumale@6"]);
    expect(one(fs, "openai")).toMatchObject({ category: "provider", detectorId: "manifests.ruby" });
    none(find("Gemfile", 'gem "rails"\ngem "pg"\n'), /./);
  });

  it("reads composer.json require and require-dev, not other keys", () => {
    const fs = find("composer.json", JSON.stringify({ name: "acme/app", require: { php: "^8.3", "openai-php/client": "^0.10", "theodo-group/llphant": "^0.9" }, "require-dev": { "php-ai/php-ml": "^0.10" }, suggest: { "anthropic-ai/sdk": "for Claude" } }, null, 2));
    expect(subjects(fs)).toEqual(["openai@5", "llphant@6", "ml:php-ml@9"]);
    expect(one(fs, "openai")).toMatchObject({ category: "provider", detectorId: "manifests.php" });
    none(find("composer.json", JSON.stringify({ require: { "laravel/framework": "^11" } }, null, 2)), /./);
  });

  it("reads a conda environment.yml dependencies list and its nested pip list with the Python table, conda names included", () => {
    const fs = find(
      "environment.yml",
      ["name: credit", "channels:", "  - conda-forge", "dependencies:", "  - python=3.11", "  - scikit-learn=1.6", "  - conda-forge::py-xgboost>=2.0", "  # - lightgbm", "  - pytorch", "  - pip", "  - pip:", "      - anthropic==0.69.0", "      - -e .", "variables:", "  - torch"].join("\n"),
    );
    expect(subjects(fs)).toEqual(["ml:scikit-learn@6", "ml:xgboost@7", "ml:torch@9", "anthropic@12"]);
    expect(one(fs, "anthropic")).toMatchObject({ category: "provider", detectorId: "manifests.python" });
    none(find("environment.yml", "name: data\ndependencies:\n  - pandas\n  - numpy=2\n"), /./);
  });

  it("reads setup.cfg install_requires and extras_require, on the key line and continuation lines, not other options", () => {
    const fs = find(
      "setup.cfg",
      ["[metadata]", "name = openai", "", "[options]", "packages = find:", "install_requires =", "    requests>=2", "    xgboost>=2.0", "    # torch", "    anthropic; python_version>='3.9'", "python_requires = >=3.9", "", "[options.extras_require]", "ml = scikit-learn>=1.5", "llm =", "    openai>=1.0", "", "[flake8]", "ignore = torch"].join("\n"),
    );
    expect(subjects(fs)).toEqual(["ml:xgboost@8", "anthropic@10", "ml:scikit-learn@14", "openai@16"]);
    expect(one(fs, "openai")).toMatchObject({ category: "provider", detectorId: "manifests.python" });
    none(find("setup.cfg", "[options]\ninstall_requires =\n    requests\n    click\n"), /./);
  });
});

describe("classical ML and deep-learning libraries", () => {
  it("reports ML libraries in Python manifests and imports as ml:<library> (model since M3), not joblib or pandas", () => {
    const req = find("requirements.txt", "scikit-learn==1.6.1\npandas==2.3.2\njoblib==1.5.1\nxgboost==3.0.5\nlightgbm==4.6.0\ntorch==2.8.0\ntensorflow-cpu==2.20.0\nsentence-transformers==5.1.1\ncatboost==1.2.8\nstatsmodels==0.14.5\nonnxruntime-gpu==1.23.0\n");
    expect(subjects(req)).toEqual(["ml:scikit-learn@1", "ml:xgboost@4", "ml:lightgbm@5", "ml:torch@6", "ml:tensorflow@7", "ml:sentence-transformers@8", "ml:catboost@9", "ml:statsmodels@10", "ml:onnxruntime@11"]);
    expect(req.every((f) => f.category === "model" && f.basis === "observed")).toBe(true);
    const py = find("scoring/train.py", "import joblib\nimport pandas as pd\nfrom sklearn.linear_model import LogisticRegression\nimport torch.nn as nn\nimport tensorflow as tf\nfrom xgboost import XGBClassifier\n");
    expect(subjects(py)).toEqual(["ml:scikit-learn@3", "ml:torch@4", "ml:tensorflow@5", "ml:xgboost@6"]);
    const js = find("src/infer.ts", 'import * as tf from "@tensorflow/tfjs-node";\nimport * as ort from "onnxruntime-node";\n');
    expect(subjects(js)).toEqual(["ml:tensorflow@1", "ml:onnxruntime@2"]);
  });

  it("reads provider integration packages as the provider they call, beside the framework", () => {
    const pyproject = find("pyproject.toml", '[project]\ndependencies = [\n  "langchain>=0.3",\n  "langchain-openai>=0.3",\n  "langchain-anthropic==0.3.9",\n]\n');
    expect(one(pyproject, "openai")).toMatchObject({ category: "provider", lineStart: 4 });
    expect(one(pyproject, "anthropic")).toMatchObject({ category: "provider", lineStart: 5 });
    expect(pick(pyproject, "langchain").map((f) => f.lineStart)).toEqual([3, 4, 5]);
    const py = find("claims/model.py", "from langchain_anthropic import ChatAnthropic\nfrom langchain_google_genai import ChatGoogleGenerativeAI\n");
    expect(one(py, "anthropic")).toMatchObject({ lineStart: 1, category: "provider" });
    expect(one(py, "google")).toMatchObject({ lineStart: 2 });
    const ts = find("src/llm.ts", 'import { ChatOpenAI } from "@langchain/openai";\nimport { anthropic } from "@ai-sdk/anthropic";\n');
    expect(one(ts, "openai")).toMatchObject({ lineStart: 1 });
    expect(one(ts, "anthropic")).toMatchObject({ lineStart: 2 });
    expect(one(ts, "vercel-ai-sdk")).toMatchObject({ lineStart: 2 });
    const google = find("src/gemini.ts", 'import { ChatVertexAI } from "@langchain/google-vertexai";\nimport { vertex } from "@ai-sdk/google-vertex";\nimport { google } from "@ai-sdk/google";\n');
    expect(pick(google, "google").map((f) => f.lineStart)).toEqual([1, 2, 3]);
    expect(one(find("requirements.txt", "llama-index-llms-gemini==0.5\n"), "google")).toMatchObject({ category: "provider", lineStart: 1 });
  });

  it("does not read Google data and tool integrations (community, Firestore, Cloud SQL) as the google model provider", () => {
    const req = find("requirements.txt", "langchain-google-community==2.0\nlangchain-google-firestore==0.5\nlangchain-google-cloud-sql-pg==0.14\nlangchain-google-alloydb-pg==0.9\nlangchain-google-spanner==0.8\nlangchain-google-datastore==0.4\nlangchain-google-bigtable==0.6\nlangchain-google-memorystore-redis==0.4\n");
    none(req, "google");
    expect(pick(req, "langchain").map((f) => f.lineStart)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const py = find("search/tools.py", "from langchain_google_community import GoogleSearchAPIWrapper\nimport langchain_google_firestore\n");
    none(py, "google");
    expect(pick(py, "langchain").map((f) => f.lineStart)).toEqual([1, 2]);
    const ts = find("src/store.ts", 'import { FirestoreChatMessageHistory } from "@langchain/google-firestore";\n');
    none(ts, "google");
    expect(one(ts, "langchain")).toMatchObject({ category: "framework", lineStart: 1 });
  });

  it("reports training and inference calls only in a file with ML evidence (inferred)", () => {
    const decide = find(
      "scoring/decide.py",
      ['import joblib', "", 'model = joblib.load("models/credit_lr.joblib")', "", "def decide(x):", "    p = model.predict_proba([x])[0][1]", "    label = model.predict([x])[0]", "    return p, label"].join("\n"),
    );
    expect(pick(decide, "ml-inference").map((f) => f.lineStart)).toEqual([6, 7]);
    expect(one(decide, "ml-inference")).toMatchObject({ category: "model", basis: "inferred", detectorId: "ml.usage" });
    const train = find("scoring/train.py", "from sklearn.linear_model import LogisticRegression\n\ndef train(x, y):\n    return LogisticRegression().fit(x, y)\n");
    expect(one(train, "ml-training")).toMatchObject({ category: "model", lineStart: 4, basis: "inferred" });
    const hf = find("train/finetune.py", "from transformers import Trainer\n\ntrainer = Trainer(model=m)\ntrainer.train()\n");
    expect(one(hf, "ml-training")).toMatchObject({ lineStart: 4 });
    // No ML evidence in the file: a predict() or fit() method is not an ML call.
    const weather = find("app/forecast.py", "from app.weather import Forecaster\n\ndef tomorrow(f: Forecaster):\n    f.fit(window=7)\n    return f.predict(days=1)\n");
    none(weather, /^ml-/);
    const comment = find("scoring/explain.py", "import xgboost\n# model.predict_proba(x) is called upstream\n");
    none(comment, "ml-inference");
  });

  it("flags deserialising model loads (joblib, pickle, torch) as model-load supply-chain signals", () => {
    const fs = find(
      "scoring/load.py",
      ['import joblib, pickle, torch', 'a = joblib.load("models/credit_lr.joblib")', 'with open("models/m.pkl", "rb") as f:', "    b = pickle.load(f)", 'c = torch.load("weights/encoder.pt", weights_only=True)'].join("\n"),
    );
    expect(one(fs, "model-load:joblib")).toMatchObject({ category: "provider", lineStart: 2, basis: "observed", detectorId: "ml.model-load" });
    expect(one(fs, "model-load:pickle")).toMatchObject({ lineStart: 4 });
    expect(one(fs, "model-load:torch")).toMatchObject({ lineStart: 5 });
    // pickle in a file with no ML library and no model file named: a data cache, not a model.
    none(find("app/cache.py", "import pickle\n\ndef read(path):\n    with open(path, 'rb') as f:\n        return pickle.load(f)\n"), /^model-load:/);
  });

  it("reports a literal cutoff on a model score and a compared named threshold as decision findings, and (since M4) where the compared threshold is set", () => {
    const text = [
      "import joblib",
      "",
      "DECLINE_THRESHOLD = 0.35",
      'model = joblib.load("models/credit_lr.joblib")',
      "",
      "def decide(applicant, retries):",
      "    p_default = model.predict_proba([applicant])[0][1]",
      "    if p_default > 0.7:",
      "        return 'decline'",
      "    if p_default >= DECLINE_THRESHOLD:",
      "        return 'refer'",
      "    if retries > 3:",
      "        return 'retry'",
      "    return 'approve' if 0.2 > model.predict_proba([applicant])[0][1] else 'refer'",
    ].join("\n");
    const fs = find("scoring/decide.py", text);
    expect(pick(fs, "threshold:literal").map((f) => f.lineStart)).toEqual([8, 14]);
    expect(one(fs, "threshold:literal")).toMatchObject({ category: "decision", basis: "inferred", detectorId: "data.decision" });
    expect(pick(fs, "threshold:DECLINE_THRESHOLD").map((f) => f.lineStart)).toEqual([3, 10]);
    // An arrow function returning a constant is not a comparison.
    none(find("src/vars.ts", "const vars = code.map((l) => SCORE_VAR.exec(l));\nconst f = () => RISK_LEVEL;\n"), /^threshold:/);
    // No model score in the file: a literal comparison is not a decision threshold.
    none(find("app/retry.py", "def again(n):\n    score = n * 2\n    return score > 0.7\n"), "threshold:literal");
  });
});

describe("Hugging Face model ids and remote code", () => {
  it("reads Hub ids passed to from_pretrained, pipeline and SentenceTransformer, resolving a constant to where it is set", () => {
    const text = [
      "import torch",
      "from transformers import AutoModel, AutoTokenizer, pipeline",
      "from sentence_transformers import SentenceTransformer",
      'MODEL_ID = "Oakhurst-Labs/cv-encoder-base"',
      "",
      "tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)",
      "model = AutoModel.from_pretrained(MODEL_ID)",
      'clf = pipeline("text-classification", model="ProsusAI/finbert")',
      'st = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")',
      'local = AutoModel.from_pretrained("./checkpoints/run-7")',
      'local2 = AutoModel.from_pretrained("models/credit-encoder")',
      "gpt2 = AutoModel.from_pretrained(",
      '    "openai-community/gpt2",',
      ")",
    ].join("\n");
    const fs = find("ranker/encode.py", text);
    expect(one(fs, "model:oakhurst-labs/cv-encoder-base")).toMatchObject({ category: "model", lineStart: 4, basis: "observed", detectorId: "ml.hub-model" });
    expect(pick(fs, "model:oakhurst-labs/cv-encoder-base")).toHaveLength(1);
    expect(one(fs, "model:prosusai/finbert")).toMatchObject({ lineStart: 8 });
    expect(one(fs, "model:sentence-transformers/all-minilm-l6-v2")).toMatchObject({ lineStart: 9 });
    expect(one(fs, "model:openai-community/gpt2")).toMatchObject({ lineStart: 13 });
    none(fs, /checkpoints|credit-encoder/);
  });

  it("does not read a dataset or a pushed model as a model the code loads", () => {
    const fs = find("train/finetune.py", 'from datasets import load_dataset\ndata = load_dataset("marrowbone/public-instructions-v2")\nmodel.push_to_hub("marrowbone/mb-chat-7b")\n');
    none(fs, /^model:/);
  });

  it("flags trust_remote_code=True, not False or a comment", () => {
    const fs = find("ranker/encode.py", 'm = AutoModel.from_pretrained(MODEL_ID, trust_remote_code=True)\nt = AutoTokenizer.from_pretrained(MODEL_ID, trust_remote_code=False)\n# trust_remote_code=True was needed for the old model\n');
    expect(pick(fs, "trust-remote-code").map((f) => f.lineStart)).toEqual([1]);
    expect(one(fs, "trust-remote-code")).toMatchObject({ category: "provider", basis: "observed", detectorId: "ml.remote-code" });
    expect(pick(find("serve/config.yaml", "model: org/name\ntrust_remote_code: true\n"), "trust-remote-code").map((f) => f.lineStart)).toEqual([2]);
  });
});

describe("raw HTTP calls to model APIs", () => {
  it("maps each model API host to its provider, in any code or config file", () => {
    const text = [
      'await fetch("https://api.openai.com/v1/chat/completions", { method: "POST" });',
      'const a = "https://api.anthropic.com/v1/messages";',
      "const g = `https://generativelanguage.googleapis.com/v1beta/models/x:generateContent?key=${k}`;",
      'const v = "https://europe-west4-aiplatform.googleapis.com/v1/projects/p/locations/l/publishers/google/models/m:predict";',
      'const z = "https://lending-east.openai.azure.com/openai/deployments/gpt4o/chat/completions";',
      'const b = "https://bedrock-runtime.eu-west-1.amazonaws.com/model/x/invoke";',
      'const m = "https://api.mistral.ai/v1/chat/completions";',
      'const c = "https://api.cohere.com/v2/chat";',
      "// fetch('https://api.openai.com/v1/embeddings') was the old path",
      'const spoof = "https://api.openai.com.example.net/v1";',
      'const docs = "https://platform.openai.com/docs";',
    ].join("\n");
    const fs = find("src/lib/raw.ts", text);
    expect(subjects(fs.filter((f) => f.detectorId === "endpoints.http"))).toEqual(["openai@1", "anthropic@2", "google@3", "google@4", "openai@5", "aws-bedrock@6", "mistral@7", "cohere@8"]);
    expect(one(fs, "openai")).toMatchObject({ category: "provider", basis: "observed" });
    expect(one(find("internal/llm/client.go", 'const endpoint = "https://api.anthropic.com/v1/messages"\n'), "anthropic")).toMatchObject({ lineStart: 1, detectorId: "endpoints.http" });
    expect(one(find("config/llm.yaml", "base_url: https://api.openai.com/v1\n"), "openai")).toMatchObject({ lineStart: 1 });
  });
});

describe("model-id grammar", () => {
  it("knows o-series, image, DeepSeek, Qwen, Phi, Gemma and Bedrock vendor.model ids", () => {
    const text = [
      'a = "o3-mini"',
      'b = client.responses.create(model="o3", input=x)',
      'c = "gpt-image-1"',
      'd = "deepseek-reasoner"',
      'e = "qwen2.5-72b-instruct"',
      'f = "phi-4"',
      'g = "gemma-3-27b-it"',
      'h = "us.anthropic.claude-sonnet-4-5-v1:0"',
      'i = "amazon.titan-embed-text-v2:0"',
      'j = "gpt-oss-120b"',
      'k = "llama3.1:8b"',
    ].join("\n");
    expect(subjects(find("app/models.py", text))).toEqual([
      "model:o3-mini@1",
      "model:o3@2",
      "model:gpt-image-1@3",
      "model:deepseek-reasoner@4",
      "model:qwen2.5-72b-instruct@5",
      "model:phi-4@6",
      "model:gemma-3-27b-it@7",
      "model:us.anthropic.claude-sonnet-4-5-v1:0@8",
      "model:amazon.titan-embed-text-v2:0@9",
      "model:gpt-oss-120b@10",
      "model:llama3.1:8b@11",
    ]);
  });

  it("does not read look-alikes as model ids", () => {
    const fs = find("src/site.ts", 'import { encode } from "gpt-tokenizer";\nconst shop = "amazon.com";\nconst step = "o3";\nconst meta = "meta.description";\n');
    none(fs, /^model:/);
  });

  it("reads Terraform and unquoted YAML ids, and in configuration only under a model-like key", () => {
    const tf = find("infra/main.tf", 'resource "aws_bedrockagent_agent" "a" {\n  foundation_model = "anthropic.claude-sonnet-4-5-v1:0"\n}\n');
    expect(one(tf, "model:anthropic.claude-sonnet-4-5-v1:0")).toMatchObject({ category: "provider", lineStart: 2 });
    const yaml = find("promptfooconfig.yaml", "providers:\n  - anthropic:messages:claude-haiku-4-5\n  - id: openai:gpt-4o-mini\ndefaultTest:\n  model: gemini-2.5-flash\n");
    expect(subjects(yaml)).toEqual(["eval:promptfoo@1", "model:claude-haiku-4-5@2", "model:gpt-4o-mini@3", "model:gemini-2.5-flash@5"]);
    const json = find("marketing/site-copy.json", '{\n  "hero": "AI-powered retail insights",\n  "model_badge": "gpt-4o",\n  "model": "gpt-4o-mini"\n}\n');
    expect(subjects(json)).toEqual(["model:gpt-4o-mini@4"]);
  });
});

describe("model artefacts", () => {
  let dir = "";
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    dir = "";
  });

  it("finds a model file by name and extension, with the format in the evidence", () => {
    const fs1 = find("models/credit_lr.joblib", "placeholder");
    expect(one(fs1, "model-artifact")).toMatchObject({ category: "provider", lineStart: 1, basis: "observed", detectorId: "ml.artifact" });
    expect(fs1[0].evidence).toContain("credit_lr.joblib");
    expect(fs1[0].evidence).toMatch(/pickle/i);
    for (const p of ["weights/model.safetensors", "llm/q4.gguf", "export/model.onnx", "ckpt/encoder.pt", "ckpt/encoder.pth", "m/model.pkl", "m/saved_model.pb", "m/pytorch_model.bin", "m/model.keras", "m/model.tflite"]) {
      expect(find(p, "x").map((f) => f.subject), p).toEqual(["model-artifact"]);
    }
    for (const p of ["docs/report.pdf", "data/train.csv", "bin/tool.bin", "assets/logo.png", "proto/schema.pb"]) expect(find(p, "x"), p).toEqual([]);
  });

  it("reports binary and oversized model files from their path without reading them as text, and still lists them as skipped", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-artifacts-"));
    fs.mkdirSync(path.join(dir, "models"));
    fs.writeFileSync(path.join(dir, "models", "credit_xgb.pkl"), Buffer.from([0x80, 0x04, 0x00, 0x95, 0x00, 0x2e]));
    fs.writeFileSync(path.join(dir, "models", "big.safetensors"), Buffer.alloc(2048, 0x41));
    fs.writeFileSync(path.join(dir, "models", "notes.bin"), Buffer.from([0x00, 0x01]));
    const r = await scanRepository(dir, { limits: { maxFileBytes: 1024 } });
    expect(r.findings.map((f) => `${f.subject}@${f.filePath}`).sort()).toEqual(["model-artifact@models/big.safetensors", "model-artifact@models/credit_xgb.pkl"]);
    expect(r.skipped).toEqual(expect.arrayContaining([{ path: "models/credit_xgb.pkl", reason: "binary" }, { path: "models/big.safetensors", reason: "too_large" }]));
  });
});

describe("hostile input: the new detectors read a 1 MB file in linear time", () => {
  const timed = (p: string, text: string) => {
    const t = performance.now();
    detectFile(p, text);
    return performance.now() - t;
  };
  /** 250 lines of about 4000 characters: the per-file and per-line caps (1 MB, 4000 characters). */
  const lines = (unit: string) => `${unit.repeat(Math.floor(3990 / unit.length))}\n`.repeat(250);

  it("JSON lines full of keys and model ids, and YAML lines full of keys", () => {
    expect(timed("config/models.json", lines('"a": "gpt-4o", '))).toBeLessThan(1000);
    expect(timed("config/models.yaml", lines("a: "))).toBeLessThan(1000);
  });

  it("Python lines full of Hub loading calls, inference calls compared with numbers, and score variables", () => {
    expect(timed("ranker/hostile.py", lines("m.from_pretrained("))).toBeLessThan(1000);
    expect(timed("scoring/hostile.py", `import torch\n${lines("0.5 > a.predict(")}`)).toBeLessThan(1000);
    const vars = Array.from({ length: 20_000 }, (_, i) => `v${i} = m.predict(x)\nif v${i} > 0.5: pass`).join("\n");
    expect(timed("scoring/vars.py", `import torch\n${vars}`)).toBeLessThan(1000);
    const consts = Array.from({ length: 20_000 }, (_, i) => `RISK_${i} = 0.5\nif x > RISK_${i}: pass`).join("\n");
    expect(timed("scoring/consts.py", consts)).toBeLessThan(1000);
  });

  it("URLs, Maven, Gradle and Go lines", () => {
    expect(timed("src/urls.go", lines('"https://api.openai.com/" '))).toBeLessThan(1000);
    expect(timed("pom.xml", lines("<dependency><groupId>com.openai</groupId><artifactId>openai-java</artifactId></dependency>"))).toBeLessThan(1000);
    expect(timed("build.gradle", lines("'a:b:c' "))).toBeLessThan(1000);
    expect(timed("cmd/main.go", `import (\n${`\t"github.com/openai/openai-go/${"a".repeat(3000)}"\n`.repeat(250)}`)).toBeLessThan(1000);
  });

  it("Cargo, Gemfile, conda and setup.cfg lines", () => {
    expect(timed("Cargo.toml", lines("[a."))).toBeLessThan(1000);
    expect(timed("Cargo.toml", `[dependencies]\n${lines("a")}`)).toBeLessThan(1000);
    expect(timed("Gemfile", lines("gem ( "))).toBeLessThan(1000);
    expect(timed("environment.yml", `dependencies:\n${lines(" - a::")}`)).toBeLessThan(1000);
    expect(timed("setup.cfg", `[options]\ninstall_requires =\n${lines(" a[")}`)).toBeLessThan(1000);
  });
});

describe("MCP tools registered by name", () => {
  it("does not read the server's own name as a tool when registerTool already names the tool", () => {
    const text = [
      'const server = new McpServer({ name: "penrose-notes", version: "0.3.0" });',
      "",
      'server.registerTool("read_note", { description: "Read a note", inputSchema: { path: z.string() } }, read);',
      "server.registerTool(",
      '  "write_note",',
      "  { description: \"Write a note\", inputSchema: { path: z.string() } },",
      "  write,",
      ");",
    ].join("\n");
    const fs = find("src/server.ts", text);
    expect(fs.filter((f) => f.category === "tool").map((f) => `${f.subject}@${f.lineStart}`)).toEqual(["tool:read_note@3", "tool:write_note@5"]);
  });
});

describe("significance and the inventory candidate for the new findings", () => {
  const base: Omit<RawFinding, "subject" | "category" | "filePath" | "lineStart" | "lineEnd" | "detectorId"> = { detectorVersion: "1", evidence: "e", confidence: "high", basis: "observed", context: "production" };
  const f = (detectorId: string, category: RawFinding["category"], subject: string, filePath: string, context: RawFinding["context"] = "production"): RawFinding => ({ ...base, detectorId, category, subject, filePath, lineStart: 4, lineEnd: 4, context });

  it("rates remote code newly trusted in production high and a Hub model swap medium; in a test, low", () => {
    const before = [f("ml.hub-model", "provider", "model:oakhurst-labs/cv-encoder-base", "ranker/encode.py")];
    const after = [f("ml.hub-model", "provider", "model:quillon-ai/cv-ranker-xl", "ranker/encode.py"), f("ml.remote-code", "provider", "trust-remote-code", "ranker/encode.py"), f("ml.remote-code", "provider", "trust-remote-code", "tests/encode_test.py", "test")];
    const d = diffFindings(before, after).map((e) => `${e.kind} ${(e.after ?? e.before)!.subject} ${(e.after ?? e.before)!.filePath} ${e.significance} ${e.rule}`);
    expect(d).toEqual(
      expect.arrayContaining([
        "added trust-remote-code ranker/encode.py high remote-code-model-new",
        "added model:quillon-ai/cv-ranker-xl ranker/encode.py medium model-changed",
        "removed model:oakhurst-labs/cv-encoder-base ranker/encode.py medium model-changed",
        "added trust-remote-code tests/encode_test.py low non-production",
      ]),
    );
  });

  it("describes Hub and classical models truthfully, and maps Bedrock ids to AWS Bedrock", () => {
    let id = 0;
    const r = (x: RawFinding): ReviewedFinding => ({ ...x, id: ++id, status: "confirmed" });
    const hub = proposeCandidate([r(f("ml.hub-model", "provider", "model:oakhurst-labs/cv-encoder-base", "ranker/encode.py")), r(f("manifests.python", "framework", "ml:torch", "requirements.txt"))]);
    expect(hub.fields.modelType?.value).not.toMatch(/provider API/);
    expect(hub.fields.modelType?.value).toContain("oakhurst-labs/cv-encoder-base");
    expect(hub.fields.modelType?.value).toMatch(/Hugging Face Hub/);
    expect(hub.fields.provider).toBeUndefined();
    const ml = proposeCandidate([r(f("manifests.python", "framework", "ml:scikit-learn", "requirements.txt")), r(f("ml.artifact", "provider", "model-artifact", "models/credit_lr.joblib"))]);
    expect(ml.fields.modelType?.value).toMatch(/scikit-learn/);
    expect(ml.fields.modelType?.value).not.toMatch(/Large language model/);
    const bedrock = [r(f("deploy.model-id", "provider", "model:anthropic.claude-sonnet-4-5-v1:0", "infra/main.tf"))];
    expect(proposeCandidate(bedrock).fields.provider?.value).toContain("AWS Bedrock");
    expect(repoScanAnswers(bedrock).g_built_on_gpai).toBe("yes");
    expect(repoScanAnswers([r(f("ml.hub-model", "provider", "model:oakhurst-labs/cv-encoder-base", "ranker/encode.py"))]).g_built_on_gpai).toBeUndefined();
  });
});
