#!/usr/bin/env bash
# Builds plan.pdf from plan.md, architecture.md, the phase files and the track research report.
# Usage: bash assets/build-plan-pdf.sh   (run from anywhere)
# Needs: pandoc, weasyprint.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
RESEARCH="$DIR/reports/researcher-261216-2105-fourmeme-flap-tracks.md"
COMPETITORS="$DIR/reports/researcher-261217-competitors-shadowflap-sealedflap-velumi.md"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$DIR"

# Print a markdown file without its YAML frontmatter.
strip_frontmatter() {
  awk 'NR==1 && /^---$/ {fm=1; next} fm && /^---$/ {fm=0; next} !fm' "$1"
}

{
  # Plan index: drop file links (dead in a PDF) and the slug comment.
  strip_frontmatter plan.md \
    | sed -E 's/\[(Phase [0-9]: [^]]+)\]\(\.\/phase-[^)]*\)/\1/' \
    | sed -E 's/\[([^]]+)\]\(\.\/reports\/researcher-261216-2105[^)]*\)/\1 (Appendix A)/' \
    | sed -E 's/\[([^]]+)\]\(\.\/reports\/researcher-261217[^)]*\)/\1 (Appendix B)/' \
    | sed '/<!-- slug/d'
  echo
  cat architecture.md
  for f in phase-0*.md; do
    echo
    strip_frontmatter "$f"
  done
  echo
  sed -E '1s/^# Research Report:/# Appendix A:/' "$RESEARCH"
  echo
  sed -E '1s/^# Competitive Deep Research:/# Appendix B:/' "$COMPETITORS"
} > "$TMP/plan-combined.md"

# task_lists is switched off so "- [ ]" prints as literal brackets:
# PDF renderers draw HTML form checkboxes as oversized blocks.
pandoc "$TMP/plan-combined.md" \
  --from gfm-task_lists-tex_math_dollars --to html5 --standalone --embed-resources \
  --resource-path="$DIR" \
  --toc --toc-depth=1 \
  --css assets/print.css \
  --metadata title="CipherRaise: a confidential crowd launcher for Flap Pool Launch" \
  --metadata subtitle="Implementation plan. BNB Chain Privacy Hackathon, Flap track (also fits Zama)" \
  --metadata date="17 December 2026. Deadline 15 January 2027, 23:59 UTC" \
  --output "$TMP/plan.html"

weasyprint "$TMP/plan.html" "$DIR/plan.pdf" 2> "$TMP/weasyprint.log" || { cat "$TMP/weasyprint.log"; exit 1; }
echo "Wrote $DIR/plan.pdf"
