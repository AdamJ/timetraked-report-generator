/**
 * Generates a combined weekly summary from daily summaries
 * Organizes content by topic/project with bullet points for major work
 * and a paragraph for smaller items
 * @param {Object} week - Week object with days array
 * @returns {Object} Object with bullets array and paragraph string
 */
export function generateWeeklySummary(week) {
  // Collect all daily summaries
  const dailySummaries = week.days
    .filter(day => day.summary && day.summary.trim())
    .map(day => ({
      summary: day.summary,
      hours: day.totalHours,
      date: day.date
    }));

  if (dailySummaries.length === 0) {
    return {
      bullets: [],
      paragraph: ''
    };
  }

  // Combine all text for analysis
  const allText = dailySummaries.map(d => d.summary).join(' ');

  // Preserve original markdown-style list blocks from daily summaries
  const listBlocks = [];
  dailySummaries.forEach(d => {
    if (!d.summary) return;
    const lines = String(d.summary).split(/\r?\n/);
    const blockLines = lines.filter(l =>
      /^(?:\s*[-*+]\s+|\s*\d+\.\s+)/.test(l)
    );
    if (blockLines.length) listBlocks.push(blockLines.join('\n'));
  });

  // Extract projects and major work items
  const workItems = extractWorkItems(allText, week.projects, dailySummaries);

  // Separate major items (significant time blocks) from minor items
  const majorItems = workItems.filter(item => item.isMajor);
  const minorItems = workItems.filter(item => !item.isMajor);

  // Create bullet points for major items, organized by project
  const bullets = groupByProject(majorItems, week.projects);

  // Create paragraph summary for minor items (also collect grammar suggestions)
  const { paragraph, suggestions } = createParagraphSummary(minorItems);

  return {
    bullets,
    paragraph,
    suggestions,
    listBlocks
  };
}

// Attempt to load write-good if available for simple grammar checks
let writeGood = null;
try {
  const wgMod = await import('write-good');
  writeGood = wgMod && (wgMod.default || wgMod);
} catch (e) {
  // not fatal if write-good not installed
  writeGood = null;
}

/**
 * Run a small grammar pass using write-good. We currently only apply
 * automatic edits for 'weasel' suggestions (remove the matched span).
 */
function grammarPass(text) {
  if (!writeGood || !text) return text;
  try {
    const suggestions = writeGood(text) || [];
    if (!suggestions.length) return text;

    // Collect ranges to remove for weasel words
    const ranges = [];
    suggestions.forEach(s => {
      const reason = (s && (s.reason || s.rule || '')).toString().toLowerCase();
      if (reason.includes('weasel')) {
        const idx =
          typeof s.index === 'number'
            ? s.index
            : s.offset
              ? text.indexOf(s.offset)
              : -1;
        const off = typeof s.offset === 'number' ? s.offset : s.length || 0;
        if (idx >= 0 && off > 0) ranges.push([idx, idx + off]);
      }
    });

    if (!ranges.length) return text;

    // Remove ranges from end to start to preserve indices
    ranges.sort((a, b) => b[0] - a[0]);
    let out = text;
    for (const [start, end] of ranges) {
      out = out.slice(0, start) + out.slice(end);
    }

    // Tidy spacing
    out = out.replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim();
    return out;
  } catch (e) {
    return text;
  }
}

/**
 * Extracts work items from the combined text
 * @param {string} text - Combined summary text
 * @param {Array} projects - List of projects
 * @param {Array} dailySummaries - Array of daily summary objects
 * @returns {Array} Work items with metadata
 */
function extractWorkItems(text, projects, dailySummaries) {
  const items = [];
  // Build sentence fragments from each daily summary, but skip lines that
  // are explicit markdown-style list items so those remain preserved in
  // the daily summary block rather than being re-parsed into the weekly
  // extraction.
  const sentences = [];
  dailySummaries.forEach(d => {
    if (!d.summary) return;
    const lines = String(d.summary).split(/\r?\n/);
    lines.forEach(line => {
      const trimmed = line.trim();
      if (!trimmed) return;

      // Skip markdown list items (e.g., '- item', '* item', '1. item')
      if (/^(?:[-*+]\s+|\d+\.\s+)/.test(trimmed)) return;

      // Split line into fragments by common connective tokens so we keep
      // smaller clauses but avoid aggressively splitting list items.
      const frags = trimmed
        .split(
          /\.\s+(?:Additionally|Also|Furthermore|Moreover|In addition|Continued|Started|Worked on|Updated|Created|Implemented|Fixed|Reviewed|Completed)/i
        )
        .map(s => s.trim())
        .filter(Boolean);

      frags.forEach(f => {
        if (f.length > 20) sentences.push(f);
      });
    });
  });

  // Keywords that indicate major work (time-consuming activities)
  const majorKeywords = [
    'prototype',
    'design',
    'implement',
    'build',
    'create',
    'develop',
    'refactor',
    'update',
    'continue',
    'expand',
    'automate',
    'migrate',
    'integrate',
    'optimize',
    'configuration',
    'documentation',
    'guide'
  ];

  // Keywords for minor work
  const minorKeywords = [
    'looked into',
    'researched',
    'checked',
    'reviewed',
    'meeting',
    'sync',
    'standup',
    'email',
    'contact',
    'found that',
    'brief'
  ];

  sentences.forEach(sentence => {
    // Clean up the sentence
    let cleaned = sentence.replace(
      /^(Additionally|Also|Furthermore|Moreover|In addition|Continued|Started|Worked on|Updated|Created|Implemented|Fixed|Reviewed|Completed)[,\s]*/i,
      ''
    );
    cleaned = cleaned.trim();

    if (!cleaned) return;

    // Determine if this is major or minor work
    const lowerText = cleaned.toLowerCase();
    const hasMajorKeyword = majorKeywords.some(kw => lowerText.includes(kw));
    const hasMinorKeyword = minorKeywords.some(kw => lowerText.includes(kw));

    // Find associated project
    let associatedProject = null;
    for (const project of projects) {
      if (cleaned.toLowerCase().includes(project.toLowerCase())) {
        associatedProject = project;
        break;
      }
    }

    items.push({
      text: cleaned,
      project: associatedProject,
      isMajor: hasMajorKeyword && !hasMinorKeyword,
      original: sentence
    });
  });

  // Deduplicate similar items
  return deduplicateItems(items);
}

/**
 * Removes duplicate or very similar work items
 * @param {Array} items - Work items
 * @returns {Array} Deduplicated items
 */
function deduplicateItems(items) {
  const unique = [];
  const seen = new Set();

  for (const item of items) {
    // Create a normalized key for comparison
    const normalized = item.text
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .split(/\s+/)
      .slice(0, 5) // First 5 words
      .join(' ');

    if (!seen.has(normalized)) {
      seen.add(normalized);
      unique.push(item);
    }
  }

  return unique;
}

/**
 * Groups work items by project and creates bullet points
 * @param {Array} items - Major work items
 * @param {Array} projects - List of projects
 * @returns {Array} Bullet point strings
 */
function groupByProject(items, projects) {
  const bullets = [];

  // Group by project
  const byProject = {};
  const noProject = [];

  items.forEach(item => {
    if (item.project) {
      if (!byProject[item.project]) {
        byProject[item.project] = [];
      }
      byProject[item.project].push(item);
    } else {
      noProject.push(item);
    }
  });

  // Create bullets for each project
  for (const [project, projectItems] of Object.entries(byProject)) {
    if (projectItems.length === 1) {
      const text = refineSentence(projectItems[0].text);
      bullets.push(`**${project}**: ${text}`);
    } else {
      // Multiple items for same project - combine them
      const combined = projectItems.map(i => i.text.trim()).join('; ');
      const text = refineSentence(combined);
      bullets.push(`**${project}**: ${text}`);
    }
  }

  // Add non-project items
  noProject.forEach(item => {
    const text = refineSentence(item.text);
    bullets.push(text);
  });

  return bullets;
}

/**
 * Creates a paragraph summary from minor items
 * @param {Array} items - Minor work items
 * @returns {string} Paragraph text
 */
function createParagraphSummary(items) {
  if (items.length === 0) return { paragraph: '', suggestions: [] };

  // Clean and normalize texts - convert to proper sentence fragments
  // Prefer the original captured sentence when available to preserve
  // punctuation and capitalization. Fall back to the cleaned text.
  // Preserve original punctuation and capitalization as much as possible.
  // Only trim outer whitespace and remove leading connector tokens; do
  // not remove internal punctuation or alter casing.
  const texts = items.map(item => {
    let text = item.original || item.text || '';
    // Trim outer whitespace but preserve internal punctuation
    text = ('' + text).trim();
    // Remove leading connector tokens used for splitting, but keep
    // punctuation that follows the token (do not strip commas inside).
    text = text.replace(
      /^(?:Additionally|Also|Furthermore|Moreover|In addition|Continued|Started|Worked on|Updated|Created|Implemented|Fixed|Reviewed|Completed)[,\s]*/i,
      ''
    );
    // Remove any leading punctuation or list markers left from source
    text = text.replace(/^[,;:\-\u2013\u2014\u2022\*\s]+/, '');
    return text;
  });

  // Determine the best prefix based on the content
  let paragraph = '';

  // Check if any item starts with past tense verbs (common in summaries)
  const startsWithAction = texts.some(t =>
    /^(looked|researched|checked|reviewed|contacted|explored|investigated|tested|verified|confirmed)/i.test(
      t
    )
  );

  // Prefer first-person voice. If any fragment already begins with "I",
  // don't add an extra leading "I" to avoid duplication.
  const anyStartsWithI = texts.some(t => /^\s*I\b/i.test(t));
  const prefix = anyStartsWithI ? '' : 'I ';

  // Join fragments into a natural list while preserving internal
  // punctuation. Use simple English conjunctions for readability.
  let body = '';
  if (texts.length === 1) {
    body = texts[0];
  } else if (texts.length === 2) {
    body = texts[0] + ' and ' + texts[1];
  } else {
    const last = texts.pop();
    body = texts.join(', ') + ', and ' + last;
  }

  // Minimal punctuation normalization:
  // - collapse multiple spaces
  // - remove space before commas
  // - ensure a single space after commas
  // - ensure sentences end with a single terminal punctuation mark
  // - capitalize letters after sentence boundaries
  body = body.replace(/\s+/g, ' ');
  body = body.replace(/\s+,/g, ',');
  body = body.replace(/,(?!\s)/g, ', ');
  body = body.trim();
  if (!/[.!?]$/.test(body)) body += '.';
  body = body.replace(/([.!?]\s+)([a-z])/g, (m, p, ch) => p + ch.toUpperCase());

  const result = (prefix + body).trim();

  // Capture write-good suggestions on the raw result before we auto-edit
  let suggestions = [];
  try {
    if (writeGood) {
      const rawSuggestions = writeGood(result) || [];
      suggestions = rawSuggestions.map(s => {
        const idx =
          typeof s.index === 'number'
            ? s.index
            : s.offset
              ? result.indexOf(s.offset)
              : -1;
        const len = typeof s.offset === 'number' ? s.offset : s.length || 20;
        const snippet = idx >= 0 ? result.substr(idx, len).trim() : '';
        return {
          reason: s.reason || s.rule || 'suggestion',
          snippet: snippet,
          index: idx,
          length: len
        };
      });
    }
  } catch (e) {
    suggestions = [];
  }

  // Apply a lightweight clarity pass before final capitalization
  const clarified = clarityPass(result);
  const final = capitalizeFirst(clarified);
  return { paragraph: final, suggestions };
}

/**
 * Lightweight clarity/grammar pass for paragraph text.
 * - Splits very long sentences into shorter sentences using ';' or commas.
 * - Removes repeated connectors and ensures terminal punctuation.
 * - Preserves code fences and inline code.
 */
function clarityPass(text) {
  if (!text) return text;
  // Preserve code fences and blocks
  if (/```/.test(text) || /^`.*`$/.test(text)) return text;

  // Remember if paragraph started with first-person marker
  const hadI = /^\s*I\b/i.test(text);

  // Remove leading I for manipulation
  let body = text.replace(/^\s*I\s+/i, '').trim();

  // Split into smaller parts: prefer semicolons, otherwise commas for long text
  let parts = body.split(/;\s*/);
  if (parts.length === 1 && body.length > 140) {
    parts = body.split(/,\s+/);
  }

  // Limit number of fragments to avoid runaway splits
  parts = parts
    .map(p => p.trim())
    .filter(Boolean)
    .slice(0, 12);

  // Clean fragments and ensure ending punctuation
  parts = parts.map(p => {
    p = p
      .replace(
        /^(Additionally|Also|Furthermore|Moreover|In addition)[,\s]*/i,
        ''
      )
      .trim();
    // Remove stray leading punctuation (commas, dashes) that may appear
    p = p.replace(/^[,;:\-\u2013\u2014\s]+/, '');
    if (!/[.!?]$/.test(p)) p = p + '.';
    return p;
  });

  let joined = parts.join(' ');
  if (hadI) joined = 'I ' + joined;
  return joined;
}

/**
 * Lightly refine a sentence for readability while preserving internal
 * punctuation. Does not alter code blocks or markdown fences.
 */
function refineSentence(text) {
  if (!text) return text;
  text = String(text).trim();

  // Preserve code fences or inline code blocks
  if (/```/.test(text) || /^`.*`$/.test(text)) return text;

  // Collapse whitespace
  text = text.replace(/\s+/g, ' ');

  // Remove leading connector tokens added by splitting
  text = text.replace(
    /^(?:Additionally|Also|Furthermore|Moreover|In addition|Continued|Started|Worked on|Updated|Created|Implemented|Fixed|Reviewed|Completed)[,\s]*/i,
    ''
  );

  // Remove leading list markers, stray commas or dashes
  text = text.replace(/^[\-\u2022\*\,\s]+/, '');

  // Trim again
  text = text.trim();

  // Capitalize first letter (respect existing capitalization beyond first char)
  // Run grammar pass (weasel word removal etc.) before capitalization
  text = grammarPass(text);
  text = capitalizeFirst(text);

  // Ensure terminal punctuation
  if (!/[.!?]$/.test(text)) text += '.';

  // Tidy spacing around commas and after sentences
  text = cleanupParagraph(text);

  return text;
}

/**
 * Cleans text by removing leading punctuation and extra spaces
 * @param {string} text - Input text
 * @returns {string} Cleaned text
 */
function cleanText(text) {
  if (!text) return text;

  // Remove leading commas, periods, and spaces
  text = text.replace(/^[,.\s]+/, '');

  // Remove trailing spaces
  text = text.trim();

  return text;
}

/**
 * Normalizes text for display in summaries
 * Lowercases everything, then capitalizes appropriately
 * @param {string} text - Input text
 * @returns {string} Normalized text
 */
function normalizeText(text) {
  if (!text) return text;
  // Use refineSentence to preserve internal punctuation and capitalization
  return refineSentence(text);
}

/**
 * Capitalizes the first letter of a string
 * @param {string} str - Input string
 * @returns {string} Capitalized string
 */
function capitalizeFirst(str) {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Capitalizes words after periods and ensures proper spacing
 * @param {string} text - Input text
 * @returns {string} Properly formatted text
 */
function cleanupParagraph(text) {
  if (!text) return text;

  // Remove spaces before commas
  text = text.replace(/\s+,/g, ',');

  // Ensure space after commas (if not already there)
  text = text.replace(/,(?!\s)/g, ', ');

  // Capitalize first letter after period + space
  text = text.replace(/\.\s+([a-z])/g, (match, letter) => {
    return '. ' + letter.toUpperCase();
  });

  // Remove multiple consecutive spaces
  text = text.replace(/\s{2,}/g, ' ');

  return text;
}
