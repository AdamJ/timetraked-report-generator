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

  // Extract projects and major work items
  const workItems = extractWorkItems(allText, week.projects, dailySummaries);

  // Separate major items (significant time blocks) from minor items
  const majorItems = workItems.filter(item => item.isMajor);
  const minorItems = workItems.filter(item => !item.isMajor);

  // Create bullet points for major items, organized by project
  const bullets = groupByProject(majorItems, week.projects);

  // Create paragraph summary for minor items
  const paragraph = createParagraphSummary(minorItems);

  return {
    bullets,
    paragraph
  };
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

  // Split by common separators: Additionally, Also, Furthermore, etc.
  const sentences = text
    .split(/\.\s+(?:Additionally|Also|Furthermore|Moreover|In addition|Continued|Started|Worked on|Updated|Created|Implemented|Fixed|Reviewed|Completed)/i)
    .map(s => s.trim())
    .filter(s => s.length > 20); // Filter out very short fragments

  // Keywords that indicate major work (time-consuming activities)
  const majorKeywords = [
    'prototype', 'design', 'implement', 'build', 'create', 'develop',
    'refactor', 'update', 'continue', 'expand', 'automate', 'migrate',
    'integrate', 'optimize', 'configuration', 'documentation', 'guide'
  ];

  // Keywords for minor work
  const minorKeywords = [
    'looked into', 'researched', 'checked', 'reviewed', 'meeting',
    'sync', 'standup', 'email', 'contact', 'found that', 'brief'
  ];

  sentences.forEach(sentence => {
    // Clean up the sentence
    let cleaned = sentence.replace(/^(Additionally|Also|Furthermore|Moreover|In addition|Continued|Started|Worked on|Updated|Created|Implemented|Fixed|Reviewed|Completed)[,\s]*/i, '');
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
      const text = normalizeText(projectItems[0].text);
      bullets.push(`**${project}**: ${text}.`);
    } else {
      // Multiple items for same project - combine them
      const combined = projectItems.map(i => normalizeText(i.text)).join(', ');
      bullets.push(`**${project}**: ${combined}.`);
    }
  }

  // Add non-project items
  noProject.forEach(item => {
    const text = normalizeText(item.text);
    bullets.push(`${text}.`);
  });

  return bullets;
}

/**
 * Creates a paragraph summary from minor items
 * @param {Array} items - Minor work items
 * @returns {string} Paragraph text
 */
function createParagraphSummary(items) {
  if (items.length === 0) return '';

  // Clean and normalize texts - convert to proper sentence fragments
  const texts = items.map(item => {
    let text = cleanText(item.text);
    // Lowercase the entire text first to normalize it
    text = text.toLowerCase();
    // Remove any mid-sentence capital letters that were copied over
    return text;
  });

  // Determine the best prefix based on the content
  let paragraph = '';

  // Check if any item starts with past tense verbs (common in summaries)
  const startsWithAction = texts.some(t =>
    /^(looked|researched|checked|reviewed|contacted|explored|investigated|tested|verified|confirmed)/i.test(t)
  );

  if (startsWithAction) {
    paragraph = 'I also ';
  } else {
    // For other cases, use a more neutral connector
    paragraph = 'Additionally, I ';
  }

  // Join the texts
  if (texts.length === 1) {
    paragraph += texts[0];
  } else if (texts.length === 2) {
    paragraph += texts[0] + ' and ' + texts[1];
  } else {
    const last = texts.pop();
    paragraph += texts.join(', ') + ', and ' + last;
  }

  // Ensure proper sentence ending
  if (!paragraph.endsWith('.')) {
    paragraph += '.';
  }

  // Clean up and capitalize properly
  return cleanupParagraph(capitalizeFirst(paragraph));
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

  // Clean first
  text = cleanText(text);

  // Lowercase everything to remove random capitals
  text = text.toLowerCase();

  // Capitalize first letter only
  text = capitalizeFirst(text);

  // Fix spacing around punctuation
  text = cleanupParagraph(text);

  return text;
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
