---
slug: w1-l1-ai-system-anatomy
week: 1
order: 1
title: "Anatomy of an AI system: models, data, thresholds and the legal definition"
track: t1-foundations
competencies: [TECHNICAL_UNDERSTANDING, LEGAL_ANALYSIS]
estimatedMinutes: 90
prerequisites:
  - "None. This lesson assumes legal training, not technical training."
objectives:
  - "Distinguish a model from an AI system, and identify the components of a deployed system that carry legal significance."
  - "Explain training and inference, scores and thresholds, foundation models, fine-tuning, retrieval augmentation and agents in precise terms."
  - "Parse each element of the AI Act definition of 'AI system' (Art. 3(1)) and test borderline cases against it."
  - "Map system components to the AI Act roles of provider and deployer."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(1), (3), (4), (11); Art. 2(1)", note: "Read the definitions in the Official Journal text." }
  - { sourceId: oecd-ai-principles, pinpoint: "Definition of an AI system", note: "Compare with Art. 3(1) word by word." }
  - { sourceId: ec-guidelines-ai-system-definition, pinpoint: "Whole document", note: "Read before forming a view on borderline systems. This library records only its title and date as verified." }
secondaryReadings:
  - { sourceId: vaswani-2017-attention, pinpoint: "Abstract; Section 1", note: "The architecture behind most current foundation models." }
  - { sourceId: lewis-2020-rag, pinpoint: "Abstract; Section 1", note: "The original framing of retrieval augmentation." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(1)", why: "Definition of 'AI system' — the gateway to the whole Regulation." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(3)-(4)", why: "Provider and deployer — roles attach to persons in relation to a specific system." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(11)", why: "'Putting into service' includes supply for own use — relevant to in-house systems." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 2(1)(c)", why: "Third-country providers and deployers are covered where the output is used in the Union." }
socraticQuestions:
  - "Before reading on: where, in a lender's credit process, would you say the 'decision' is made — in the model, the threshold, the underwriter, or the policy that set the threshold? Defend one answer."
  - "Art. 3(1) says an AI system 'may exhibit adaptiveness after deployment'. If adaptiveness is optional, what work is the word doing in the definition?"
  - "Which element of Art. 3(1) would you rely on to argue that a hand-built logistic-regression scorecard is (or is not) an AI system? What would you need to know about how it was built?"
  - "If a foundation model is fine-tuned by a bank on its own data, which party controls which risks? Does your answer change if the bank only adds retrieval over its policy documents?"
  - "An agent that can call tools acts in the world. Which element of the definition captures that, and is the definition well suited to systems that chain many model calls?"
exercises:
  - { id: w1-l1-ex1, title: "Decompose the fictional QPD Engine", prompt: "Using the Quillmere case, list every component (data sources, categoriser, model, thresholds, review queue, chat assistant, partner API). For each, state who designs it, who can change it, and which output it produces. Then mark which components you think fall inside the 'AI system' and why." }
  - { id: w1-l1-ex2, title: "Definition stress test", prompt: "Write 300 words testing Art. 3(1) against two systems: (a) a fixed rule set written by credit officers; (b) a gradient-boosted model retrained quarterly. Identify which element distinguishes them, and what fact you would need to confirm your view." }
quizId: w1-l1-quiz
---

## Why lawyers need the anatomy

Regulation attaches obligations to *systems*, *models* and *persons in roles*. To apply those categories you need to know what the parts of a deployed AI system are, who controls each part, and where a legally significant decision is actually produced. Most analytical errors in AI compliance work come from treating "the AI" as a single object.

## 1. Model versus system

A **model** is a learned mathematical function: given an input (for example, an applicant's features), it computes an output (for example, a probability of default). A **system** is everything needed to turn that function into an effect in the world:

- **Data pipelines** that collect, transform and feed inputs (including other models — in the fictional Quillmere case, a vendor model that categorises bank transactions).
- **The model** itself, with its parameters.
- **Decision logic** around the model: thresholds, business rules, overrides.
- **Interfaces**: the underwriter's screen, the customer email, the partner API.
- **People and processes**: who reviews, how long they have, what they can see, whether their overrides are analysed.

The legal definition in the AI Act is framed at the level of the *system* ([[src:eu-ai-act-2024-1689|Art. 3(1)]]), while general-purpose AI *models* have a separate regime (Chapter V). Keep the two levels apart.

## 2. Learning, training and inference

In **supervised learning**, a model is fitted to historical examples whose outcomes are known (for credit, past loans labelled "repaid" or "defaulted"). **Training** adjusts the model's parameters to reduce a loss — a measure of how wrong its predictions are on the training data. Practitioners hold back validation and test data to estimate how the model will perform on cases it has not seen (**generalisation**). A model that fits its training data too closely and performs worse on new data is **overfitted**.

**Inference** is the use of the trained model: the parameters are (typically) fixed and the model computes an output for a new input. Training is usually done by the developer; inference happens every time the system is used. The distinction matters legally because control shifts: the deployer usually controls *inputs at inference time*, while the developer controls *training data and design*. The AI Act reflects this — for example, a deployer must ensure input data is relevant and sufficiently representative only "to the extent the deployer exercises control over the input data" ([[src:eu-ai-act-2024-1689|Art. 26(4)]]).

Models are also **retrained** on newer data. A model retrained quarterly is not the same model as last quarter's; governance must decide when a retrained model needs fresh validation and documentation.

## 3. Scores are not decisions

Many AI systems output a **score**, not a decision. A credit model outputs a probability; the organisation then applies **thresholds** (approve below X, decline above Y, refer to a human in between) and **business rules** (pricing bands, exclusions). The legally significant choices — how many applicants are automatically declined, who gets human review, how errors are distributed — are often made in the thresholds and workflow, which are policy choices by the organisation, not properties of the model.

Two consequences follow:

1. Accuracy is not one number. Moving a threshold trades **false positives** (approving people who will default) against **false negatives** (declining people who would have repaid). Who bears each error is a distributive question.
2. Human review is only as meaningful as its design. A reviewer who sees a score and five reason codes for three minutes may in practice ratify the score. The CJEU's treatment of credit scores under GDPR Art. 22 turns on whether a third party "draws strongly" on the score ([[src:cjeu-c-634-21|C-634/21, operative part]]).

## 4. Neural networks, transformers and foundation models

A **neural network** is a model composed of many layers of simple parameterised operations; training adjusts millions or billions of parameters by gradient-based optimisation. The **Transformer** architecture, based on attention mechanisms rather than recurrence or convolution ([[src:vaswani-2017-attention|Vaswani et al. 2017]]), underlies most current large language models.

**Foundation models** (in AI Act terms, close to "general-purpose AI models") are trained on very large, broad datasets — for language models, typically to predict the next token of text — and then adapted. Common adaptation techniques:

- **Fine-tuning**: further training on a narrower dataset, which changes the model's parameters.
- **Instruction tuning and preference-based training**: further training to make outputs follow instructions and reflect human preferences.
- **Retrieval augmentation (RAG)**: at inference time, the system retrieves documents and supplies them to the model as context. The model's parameters do not change; what changes is the input. RAG was proposed partly to address the difficulty of updating knowledge stored in parameters and of providing provenance ([[src:lewis-2020-rag|Lewis et al. 2020]]).
- **Tool use and agents**: the system lets the model call external tools (search, code execution, APIs) and loop over multiple steps toward a goal. Agents raise distinctive questions of autonomy, delegated authority and traceability.

Why this matters legally: fine-tuning changes the model and may change who is responsible for it; retrieval changes inputs and therefore the deployer's sphere of control; agents act, so their outputs can "influence physical or virtual environments" directly.

## 5. The lifecycle

A practical lifecycle has these stages: problem framing → data collection and preparation → model development and training → evaluation and validation → deployment → monitoring → retraining, modification or decommissioning. Each stage generates documentation and decisions that later become evidence. Governance frameworks such as the NIST AI RMF organise risk activities across this lifecycle ([[src:nist-ai-rmf-1-0|NIST AI 100-1, Part 2]]).

## 6. The legal definition, element by element

The AI Act defines an AI system as:

> "a machine-based system that is designed to operate with varying levels of autonomy and that may exhibit adaptiveness after deployment, and that, for explicit or implicit objectives, infers, from the input it receives, how to generate outputs such as predictions, content, recommendations, or decisions that can influence physical or virtual environments" ([[src:eu-ai-act-2024-1689|Art. 3(1)]]).

Read it as a set of elements:

| Element | Question to ask |
|---|---|
| Machine-based | Is it implemented on computing hardware? (Almost always yes.) |
| Varying levels of autonomy | Does it operate with some independence from human involvement? |
| *May* exhibit adaptiveness after deployment | Optional — a static model can qualify. |
| Explicit or implicit objectives | What is it optimised or designed to achieve? |
| **Infers, from the input it receives, how to generate outputs** | The usual pivot: does the system derive how to produce outputs, rather than execute rules fully specified by humans? |
| Outputs that can influence physical or virtual environments | Predictions, content, recommendations or decisions with effect. |

The OECD definition, updated in 2024, uses almost the same structure ([[src:oecd-ai-principles|OECD AI Principles, definition]]). That alignment is deliberate policy: shared definitions make cross-border compliance and comparison tractable. The Commission has issued guidelines on the definition ([[src:ec-guidelines-ai-system-definition|Commission guidelines, 6 Feb 2025]]); read them before taking a position on borderline cases, and remember that guidelines are not binding interpretations of the Regulation.

## 7. Roles attach to persons, per system

The AI Act's **provider** is a person that develops an AI system (or has it developed) and places it on the market or puts it into service under its own name or trademark ([[src:eu-ai-act-2024-1689|Art. 3(3)]]). "Putting into service" includes supply "for own use" ([[src:eu-ai-act-2024-1689|Art. 3(11)]]). A **deployer** is a person "using an AI system under its authority" outside personal non-professional activity ([[src:eu-ai-act-2024-1689|Art. 3(4)]]).

So an organisation that builds a model in-house and uses it can be both provider and deployer of that system — and a different role for another system it buys. Roles are assessed per system, not per company.

## Policy debates to keep in view

- **Breadth of the definition.** A broad, technology-neutral definition is future-proof but may sweep in conventional statistical tools; a narrow one is precise but easily outpaced. Where would you draw the line, and who should draw it — the legislature, the Commission through guidelines, or courts?
- **Model-level versus system-level regulation.** Regulating systems tracks harms in context; regulating models reaches upstream actors who shape every downstream use. The AI Act does both. Is the split coherent?
- **Agents.** Definitions built around "outputs" may fit poorly with systems that act through many steps. Is that a definitional problem or an obligations problem?

## Summary

A deployed AI system is a chain of data, model, decision logic, interfaces and people. Legal analysis must locate decisions in that chain, identify who controls each link, and apply definitions element by element. The decisive element of the legal definition is usually inference; the decisive facts are usually about thresholds, workflow and control.
