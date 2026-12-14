# LLM Theory and AI Lab Practice (in Russian)

<a href="https://github.com/ilyautov/llm-manual-lab/releases/download/v1.4/Teoriya_LLM_polnyj_manual.pdf"><img align="right" src="book/Cover.jpg" width="150" alt="Теория LLM и практика AI-лаборатории"></a>

**[Book in Russian (PDF, 225 pages)](https://github.com/ilyautov/llm-manual-lab/releases/download/v1.4/Teoriya_LLM_polnyj_manual.pdf)** · [Lab (ZIP)](https://github.com/ilyautov/llm-manual-lab/releases/download/v1.4/01-LLM.zip) · [All three books and the joint project](https://github.com/ilyautov/llm-manual-lab/releases/tag/trilogy-2026.12.14)

The first lesson takes 15–20 minutes. Open the page after the cover in the PDF. For the browser version, extract the [trilogy bundle](https://github.com/ilyautov/llm-manual-lab/releases/download/trilogy-2026.12.14/LLM-Goro.zip), open its `START.html` and choose «Первое занятие».

For the chapter labs and assessment, extract `01-LLM.zip` and open the `START.html` inside that folder.

A Russian-language textbook on how large language models work and what surrounds them in a product: tokenization, attention, pretraining, SFT, RLHF, DPO, RLVR, LoRA, inference, KV cache, RAG, tool calls, prompt injection, evaluation. Comes with a reproducible TypeScript laboratory and an optional live lab on a local Ollama model.

- [Interactive atlas](interactive/index.html) · [Changelog](CHANGELOG.md) · [Report an error](https://github.com/ilyautov/llm-manual-lab/issues/new/choose)
- The book itself is Russian-only for now; this file explains the repository for international visitors.

## Volume I · Goro edition · 2026.12.14

For ordinary reading open the PDF and full lab together. For independent assessment open [START.md](START.md) in llm-start.zip, save dated predictions, and then open [CODE.md](CODE.md) in llm-code.zip. Engineers save three student.ts files and their own tests. Managers complete the printed sheets 01-Manager.pdf and 02-Manager.pdf without code. Only then open the book and full lab. Copy only the three student.ts files to their corresponding paths for the engineering assessment. Save the first discrepancy and defend your decision on a new case.

The 225-page edition includes a three-part capstone on parcel acceptance. Start with [the original workflow](labs/parcel/README.md), then [compare model builds](labs/generations/README.md) on the same cases. Run `npm run models -- list` before opening the [offline viewer](interactive/models.html). The student exercise `npm run defence` is expected to fail until you implement `assess`. Save both plans before revealing the first key. Finish with [the independent exercise](labs/defence/README.md) and `npm run project -- show 42`. The three levels are reproduction, controlled change and independent design with an oral defence.

## The laboratory

```bash
npm test          # deterministic tests, no network, no dependencies
npm run demo      # "я люблю чай" → token IDs → logits → softmax → loss → gradient
npm run attention # one causal attention head, computed by hand
npm run selector  # train a small causal transformer and compare learning objectives
npm run families  # replay the saved Qwen2.5 parcel experiment
npm run controls  # check the additional starts, rounding and distillation
npm run review    # inspect synthetic cases and paired budgets
npm run parcel -- dev  # four practice cases before the held-out assignment
npm run live      # optional Ollama exercise after local-only setup
```

The [final assignment](labs/parcel/README.md) compares a form with two ways of reading free-form Russian messages. Its two offline snapshots contain 80 responses from Qwen2.5-7B. The optional live exercise needs local weights and [cloud features disabled](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). A loopback address alone does not establish where inference runs.

Book sources and the Python PDF pipeline live in [manual/](manual/README.md); fonts are committed, so the book builds from a clean clone.

## Series

1. LLM Theory and AI Lab Practice (this repo)
2. [Agent Engineering](https://github.com/ilyautov/agents-manual-lab)
3. [RAG: Search, Context, Answer](https://github.com/ilyautov/rag-manual-lab)

## Licenses

Book text: CC BY-NC 4.0. Laboratory code: MIT. Fonts: SIL OFL 1.1 / free licenses.

## Building the book

`python manual/build_manual.py` creates a working PDF. The downloadable edition in `book/` has a separate layout and illustrations. See [release instructions](RELEASE.md).
