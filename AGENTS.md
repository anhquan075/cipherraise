# CipherRaise Repository Rules (`AGENTS.md`)

## 1. Always Search & Use VAS Skills First
Before implementing or debugging in a specialized domain (Solidity, Foundry, smart-contract security, React/Vite, testing, DevOps, etc.):
1. Search the local Vie Agentic Skill (VAS) catalog:
   ```bash
   python3 ~/.gemini/config/vie-agentic-skills/vas.py search "<topic>"
   ```
2. Inspect candidate skills (`vas.py show <skill_id>`), install matching skills into `.agents/skills/` (workspace) or `~/.gemini/config/skills/` (global), and read their `SKILL.md` + `resources/` before writing code or tests:
   ```bash
   python3 ~/.gemini/config/vie-agentic-skills/vas.py install <skill_id> --mode copy --dest .agents/skills
   ```

## 2. Core Repository Invariants
- **`contracts/src/flap/` is immutable:** Copied verbatim from `flap-sh/FlapPoolLaunchVaultExample` (`29334f689774f6b3a39720b3fc802ab0d6a61718`). Never rename or modify files inside `contracts/src/flap/`.
- **Active implementation plan:** [plans/261216-2127-confidential-flap-launcher/plan.md](./plans/261216-2127-confidential-flap-launcher/plan.md).
- **Spike isolation:** Throwaway experiment code lives in `spike/` and `contracts/test/spike/` and must never be imported by production `contracts/src/`.
- **Privacy honesty:** Zama FHE hides *amounts*, not *addresses*. Never claim wallet anonymity in docs, contracts, or UI.
