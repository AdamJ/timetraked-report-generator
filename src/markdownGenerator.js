import { generateWeeklySummary } from './summaryGenerator.js';

/**
 * Generates a markdown summary from weekly data
 * @param {Array} weeks - Array of week objects
 * @param {Object} options - Configuration options
 * @returns {string} Markdown formatted summary
 */
export function generateMarkdown(weeks, options = {}) {
  const {
    includeDailySummaries = true,
    includeStats = {
      revenue: true,
      projectRate: true,
      projects: true,
      billable: true,
      nonBillable: true
    }
  } = options;

  let markdown = "# Adam Jolicoeur's Weekly Work Summary\n\n";
  markdown += `Generated on: ${new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })}\n\n`;
  markdown += '---\n\n';

  if (weeks.length === 0) {
    markdown += '*No work entries found.*\n';
    return markdown;
  }

  weeks.forEach((week, index) => {
    markdown += generateWeekSection(
      week,
      index,
      includeDailySummaries,
      includeStats
    );
  });

  // Add overall summary
  markdown += generateOverallSummary(weeks, includeStats);

  return markdown;
}

/**
 * Generates markdown for a single week
 * @param {Object} week - Week object
 * @param {number} index - Week index
 * @param {boolean} includeDailySummaries - Whether to include daily summaries
 * @returns {string} Markdown section
 */
function generateWeekSection(week, index, includeDailySummaries, includeStats) {
  let section = '';

  const startDate = formatDate(week.startDate);
  const endDate = formatDate(week.endDate);

  section += `## Week ${index + 1}: ${startDate} - ${endDate}\n\n`;

  // Combined weekly summary
  const weeklySummary = generateWeeklySummary(week);

  if (weeklySummary.bullets.length > 0 || weeklySummary.paragraph) {
    section += '### Summary\n\n';

    // Add bullet points
    weeklySummary.bullets.forEach(bullet => {
      section += `- ${bullet}\n`;
    });

    // Add paragraph if exists
    if (weeklySummary.paragraph) {
      section += `\n${weeklySummary.paragraph}\n`;

      // (writing suggestions removed)
      // Preserve original markdown list blocks from daily summaries
      if (weeklySummary.listBlocks && weeklySummary.listBlocks.length > 0) {
        section += '\n';
        weeklySummary.listBlocks.forEach(block => {
          section += `${block}\n\n`;
        });
      }
    }

    section += '\n';
  }

  // Week statistics

  section += '### Statistics\n\n';
  section += `- **Total Hours:** ${week.totalHours.toFixed(2)} hours\n`;
  if (includeStats.billable) {
    section += `- **Billable Hours:** ${week.billableHours.toFixed(2)} hours\n`;
  }
  if (includeStats.nonBillable) {
    section += `- **Non-Billable Hours:** ${week.nonBillableHours.toFixed(2)} hours\n`;
  }
  if (includeStats.revenue) {
    section += `- **Revenue:** $${week.revenue.toFixed(2)}\n`;
  }
  section += `- **Total Tasks:** ${week.totalTasks}\n`;

  if (includeStats.projects && week.projects.length > 0) {
    const projects = includeStats.projectRate
      ? week.projects
      : week.projects.map(p => p.replace(/\s*\(\$[^)]*\/hour\)/, ''));
    section += `- **Projects:** ${projects.join(', ')}\n`;
  }

  section += '\n';

  // Daily breakdown (optional)
  if (includeDailySummaries) {
    section += `### Daily Breakdown: Week ${index + 1}\n\n`;
  }

  // Sort days within the week (most recent first)
  const sortedDays = [...week.days].sort((a, b) => b.date - a.date);

  if (includeDailySummaries) {
    sortedDays.forEach(day => {
      section += `#### ${day.dayOfWeek}, ${formatDate(day.date)}\n\n`;

      if (day.startTime && day.endTime) {
        section += `**Time:** ${day.startTime} - ${day.endTime} (${day.totalHours.toFixed(2)} hours)\n\n`;
      }

      if (day.summary) {
        if (isMarkdownBlock(day.summary)) {
          section += `**Summary:**\n\n`;
          section += `${day.summary}\n\n`;
        } else {
          section += `**Summary:** ${day.summary}\n\n`;
        }
      }

      section += `**Stats:**\n`;
      if (includeStats.billable) {
        section += `- Billable: ${day.billableHours.toFixed(2)} hours\n`;
      }
      if (includeStats.nonBillable) {
        section += `- Non-Billable: ${day.nonBillableHours.toFixed(2)} hours\n`;
      }
      if (includeStats.revenue) {
        section += `- Revenue: $${day.revenue.toFixed(2)}\n`;
      }
      section += '\n';

      if (day.tasks.length > 0) {
        section += '**Tasks:**\n\n';
        day.tasks.forEach(task => {
          const projectName = includeStats.projectRate
            ? task.project
            : task.project.replace(/\s*\(\$[^)]*\/hour\)/, '');
          if (includeStats.projects) {
            section += `- ${task.name} (${task.duration}) - ${projectName}\n`;
          } else {
            section += `- ${task.name} (${task.duration})\n`;
          }
        });
        section += '\n';
      }
    });
  }

  section += '---\n\n';

  return section;
}

/**
 * Heuristic to detect whether a text block looks like Markdown.
 * Returns true for multi-line text, code fences, headings, lists, blockquotes, or links.
 */
function isMarkdownBlock(text) {
  if (!text || typeof text !== 'string') return false;
  if (text.indexOf('\n') !== -1) return true;
  const t = text.trim();
  if (/^#{1,6}\s+/.test(t)) return true; // heading
  if (/^[-*+]\s+/.test(t)) return true; // list item
  if (/^>\s+/.test(t)) return true; // blockquote
  if (/```/.test(text)) return true; // code fence
  if (/\[.+\]\(.+\)/.test(text)) return true; // link
  return false;
}

/**
 * Generates overall summary section
 * @param {Array} weeks - Array of week objects
 * @returns {string} Markdown section
 */
function generateOverallSummary(
  weeks,
  includeStats = {
    revenue: true,
    projectRate: true,
    projects: true,
    billable: true,
    nonBillable: true
  }
) {
  let section = '## Overall Summary\n\n';

  const totalHours = weeks.reduce((sum, week) => sum + week.totalHours, 0);
  const totalBillable = weeks.reduce(
    (sum, week) => sum + week.billableHours,
    0
  );
  const totalNonBillable = weeks.reduce(
    (sum, week) => sum + week.nonBillableHours,
    0
  );
  const totalRevenue = weeks.reduce((sum, week) => sum + week.revenue, 0);
  const totalTasks = weeks.reduce((sum, week) => sum + week.totalTasks, 0);

  // Collect all unique projects
  const allProjects = new Set();
  weeks.forEach(week => {
    week.projects.forEach(project => allProjects.add(project));
  });

  section += `- **Total Weeks:** ${weeks.length}\n`;
  section += `- **Total Hours:** ${totalHours.toFixed(2)} hours\n`;
  if (includeStats.billable) {
    section += `- **Total Billable:** ${totalBillable.toFixed(2)} hours\n`;
  }
  if (includeStats.nonBillable) {
    section += `- **Total Non-Billable:** ${totalNonBillable.toFixed(2)} hours\n`;
  }
  if (includeStats.revenue) {
    section += `- **Total Revenue:** $${totalRevenue.toFixed(2)}\n`;
  }
  section += `- **Total Tasks:** ${totalTasks}\n`;

  if (includeStats.projects && allProjects.size > 0) {
    const projects = Array.from(allProjects).map(p => {
      return includeStats.projectRate
        ? p
        : p.replace(/\s*\(\$[^)]*\/hour\)/, '');
    });
    section += `- **Projects Worked On:** ${projects.join(', ')}\n`;
  }

  section += '\n---\n\n';
  section +=
    '> Generated for [Adam Jolicoeur](mailto:ajolicoeur@componentassembly.com) using the Weekly Summary Generator\n';

  return section;
}

/**
 * Formats a date object to readable string
 * @param {Date} date - Date object
 * @returns {string} Formatted date string
 */
function formatDate(date) {
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });
}
