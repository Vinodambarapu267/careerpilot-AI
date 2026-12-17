type OrderedXmlNode = Record<string, unknown>;

export interface DocxBlankCleanupResult {
  removedLeading: number;
  removedMiddle: number;
  removedTrailing: number;
}

function serializeNode(node: unknown): string {
  return JSON.stringify(node);
}

function hasTextContent(pNode: OrderedXmlNode): boolean {
  const json = serializeNode(pNode);
  const matches = json.match(/"#text":"([^"]*)"/g) ?? [];
  return matches.some((m) => {
    const val = m.slice('"#text":"'.length, -1);
    return val.trim().length > 0;
  });
}

function hasProtectedElement(pNode: OrderedXmlNode): boolean {
  const json = serializeNode(pNode);
  return /"(?:w:drawing|w:pict|w:fldChar|w:instrText|w:hyperlink|w:bookmarkStart|w:sectPr|w:tbl)"/.test(
    json
  );
}

function hasPageBreak(pNode: OrderedXmlNode): boolean {
  const json = serializeNode(pNode);
  return /"w:pageBreakBefore"/.test(json) || (/"w:br"/.test(json) && /"page"/.test(json));
}

function isEmptyCleanupCandidate(node: OrderedXmlNode): boolean {
  if (!("w:p" in node)) return false;
  if (hasTextContent(node)) return false;
  if (hasProtectedElement(node)) return false;
  return true;
}

/**
 * Safely removes unintended blank-page triggers from a parsed word/document.xml body array:
 * - Leading empty page-break paragraphs
 * - Redundant consecutive empty page-break paragraphs in the middle (preserving single intentional breaks)
 * - Trailing empty paragraphs before w:sectPr
 */
export function cleanupUnintendedBlankPageNodes(
  bodyChildren: OrderedXmlNode[]
): DocxBlankCleanupResult {
  let removedLeading = 0;
  let removedMiddle = 0;
  let removedTrailing = 0;

  // 1. Remove leading empty paragraphs that force an initial blank page
  while (bodyChildren.length > 1) {
    const first = bodyChildren[0];
    if (isEmptyCleanupCandidate(first) && hasPageBreak(first)) {
      bodyChildren.shift();
      removedLeading++;
    } else {
      break;
    }
  }

  // 2. Remove redundant consecutive empty page-break paragraphs in the middle
  //    (keep a single intentional page break between non-empty sections)
  const filtered: OrderedXmlNode[] = [];
  for (let i = 0; i < bodyChildren.length; i++) {
    const curr = bodyChildren[i];
    const prev = filtered[filtered.length - 1];
    if (
      prev &&
      isEmptyCleanupCandidate(curr) &&
      hasPageBreak(curr) &&
      isEmptyCleanupCandidate(prev) &&
      hasPageBreak(prev)
    ) {
      removedMiddle++;
      continue;
    }
    filtered.push(curr);
  }
  bodyChildren.length = 0;
  bodyChildren.push(...filtered);

  // 3. Remove trailing empty paragraphs right before the final w:sectPr (or end of body)
  const hasTrailingSectPr =
    bodyChildren.length > 0 && "w:sectPr" in bodyChildren[bodyChildren.length - 1];
  const lastContentUpperBound = hasTrailingSectPr
    ? bodyChildren.length - 2
    : bodyChildren.length - 1;

  for (let i = lastContentUpperBound; i >= 1; i--) {
    if (isEmptyCleanupCandidate(bodyChildren[i])) {
      bodyChildren.splice(i, 1);
      removedTrailing++;
    } else {
      break;
    }
  }

  return { removedLeading, removedMiddle, removedTrailing };
}
