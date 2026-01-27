// Import pdf-parse in a way that works for both ESM and CommonJS variants.
// Use top-level dynamic import and prefer `.default` when present.
let pdfParse;
try {
  const mod = await import('pdf-parse');
  pdfParse = mod && (mod.default || mod);
} catch (e) {
  // Fallback to require via createRequire if dynamic import fails
  const { createRequire } = await import('module');
  const require = createRequire(import.meta.url);
  // eslint-disable-next-line global-require
  pdfParse = require('pdf-parse');
}

/**
 * Parses time tracking PDF and extracts structured data
 * @param {Buffer} pdfBuffer - PDF file buffer
 * @returns {Promise<Array>} Array of daily entries
 */
export async function parsePDF(pdfBuffer) {
  let text = '';
  try {
    // Support older API where pdfParse is a function: pdfParse(buffer)
    if (typeof pdfParse === 'function') {
      const data = await pdfParse(pdfBuffer);
      text = data && (data.text || data || '');
    } else if (pdfParse && typeof pdfParse.PDFParse === 'function') {
      // Newer API provides PDFParse class
      const Parser = pdfParse.PDFParse;
      const parser = new Parser({ data: pdfBuffer });
      const result = await parser.getText();
      text =
        (result &&
          (result.text ||
            (result.pages && result.pages.map(p => p.text).join('\n\n')))) ||
        '';
      try {
        await parser.destroy();
      } catch (e) {
        // ignore cleanup errors
      }
    } else {
      console.error('Unsupported pdf-parse API shape');
      return [];
    }
  } catch (err) {
    console.error(
      'PDF parsing failed:',
      err && err.message ? err.message : err
    );
    // Return empty days array on parse failure to avoid unhandled rejections
    return [];
  }

  // Split by date headers to get individual days
  const days = extractDays(text);

  return days;
}

/**
 * Extracts individual day entries from PDF text
 * @param {string} text - Raw PDF text
 * @returns {Array} Array of parsed day objects
 */
function extractDays(text) {
  const days = [];

  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line);

  let currentDay = null;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Check if this line contains a date
    const dateMatch = line.match(
      /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/
    );

    if (dateMatch) {
      // Save previous day if exists
      if (currentDay) {
        days.push(currentDay);
      }

      // Start new day
      const [_, dayOfWeek, month, day, year] = dateMatch;
      currentDay = {
        date: new Date(`${month} ${day}, ${year}`),
        dayOfWeek,
        rawDate: line,
        summary: '',
        tasks: [],
        totalHours: 0,
        billableHours: 0,
        nonBillableHours: 0,
        revenue: 0
      };

      // Extract time and financial info from next few lines
      // Increased to 100 to handle page breaks, task tables, and varied PDF layouts
      let j = i + 1;
      while (j < lines.length && j < i + 100) {
        const nextLine = lines[j];

        // Match: "Started: 08:00 AM Ended: 05:30 PM 9 hours 30 minutes"
        if (nextLine.includes('Started:') && nextLine.includes('Ended:')) {
          const timeMatch = nextLine.match(
            /Started:\s*([\d:]+\s*[AP]M)\s+Ended:\s*([\d:]+\s*[AP]M)\s+([\d.]+)\s+hours?/i
          );
          if (timeMatch) {
            currentDay.startTime = timeMatch[1];
            currentDay.endTime = timeMatch[2];
          }
        }

        // Match: "Total 9.50h Billable: 8.50h Non-billable: 1.00h Revenue: $850.23"
        // Also handle variations with different spacing and casing
        if (
          nextLine.includes('Total') &&
          (nextLine.includes('Billable') || nextLine.includes('billable'))
        ) {
          const totalsMatch = nextLine.match(
            /Total\s+([\d.]+)h\s+Billable:\s+([\d.]+)h\s+Non-billable:\s+([\d.]+)h\s+Revenue:\s+\$?([\d,]+\.?\d*)/i
          );
          if (totalsMatch) {
            currentDay.totalHours = parseFloat(totalsMatch[1]);
            currentDay.billableHours = parseFloat(totalsMatch[2]);
            currentDay.nonBillableHours = parseFloat(totalsMatch[3]);
            currentDay.revenue = parseFloat(totalsMatch[4].replace(/,/g, ''));
          } else {
            // Try alternative pattern with different spacing
            const altMatch = nextLine.match(
              /Total[\s:]+([\d.]+)h.*?Billable[\s:]+([\d.]+)h.*?billable[\s:]+([\d.]+)h.*?Revenue[\s:]+\$?([\d,]+\.?\d*)/i
            );
            if (altMatch) {
              currentDay.totalHours = parseFloat(altMatch[1]);
              currentDay.billableHours = parseFloat(altMatch[2]);
              currentDay.nonBillableHours = parseFloat(altMatch[3]);
              currentDay.revenue = parseFloat(altMatch[4].replace(/,/g, ''));
            }
          }
        }

        // Also check if total hours appear separately on their own line
        const totalOnlyMatch = nextLine.match(/^Total\s+([\d.]+)h$/i);
        if (totalOnlyMatch && currentDay.totalHours === 0) {
          currentDay.totalHours = parseFloat(totalOnlyMatch[1]);
        }

        // Check for billable on separate line
        const billableMatch = nextLine.match(/^Billable:\s+([\d.]+)h$/i);
        if (billableMatch) {
          currentDay.billableHours = parseFloat(billableMatch[1]);
        }

        // Check for non-billable on separate line
        const nonBillableMatch = nextLine.match(/^Non-billable:\s+([\d.]+)h$/i);
        if (nonBillableMatch) {
          currentDay.nonBillableHours = parseFloat(nonBillableMatch[1]);
        }

        // Check for revenue on separate line
        const revenueMatch = nextLine.match(/^Revenue:\s+\$?([\d,]+\.?\d*)/i);
        if (revenueMatch) {
          currentDay.revenue = parseFloat(revenueMatch[1].replace(/,/g, ''));
        }

        // Check for "Daily Summary" section
        if (nextLine === 'Daily Summary') {
          j++;
          // Collect summary lines until we hit the task table or next day
          let summaryLines = [];
          while (j < lines.length) {
            const summaryLine = lines[j];

            // Stop conditions
            const isNextDay = summaryLine.match(
              /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),\s*[A-Za-z]+\s+\d{1,2},\s*\d{4}/
            );
            const isTaskTable =
              summaryLine.includes('Task') ||
              summaryLine.includes('Project') ||
              summaryLine.includes('Start') ||
              summaryLine.includes('End') ||
              summaryLine.includes('Duration');
            const isTimeInfo =
              summaryLine.includes('Started:') ||
              summaryLine.includes('Ended:');
            const isTotalInfo =
              summaryLine.match(/Total\s+[\d.]+h/) ||
              summaryLine.includes('Billable:') ||
              summaryLine.includes('Revenue:');

            if (isNextDay || isTaskTable || isTimeInfo || isTotalInfo) {
              break;
            }

            if (
              summaryLine &&
              summaryLine !== 'ARCHIVE' &&
              summaryLine !== 'Daily Summary'
            ) {
              summaryLines.push(summaryLine);
            }
            j++;
          }
          currentDay.summary = summaryLines.join(' ').trim();
          break;
        }

        j++;
      }

      i = j;
    } else {
      i++;
    }
  }

  // Add the last day
  if (currentDay) {
    days.push(currentDay);
  }

  // Parse tasks for each day
  days.forEach(day => {
    day.tasks = extractTasks(text, day.rawDate);
  });

  return days;
}

/**
 * Extracts tasks for a specific day
 * @param {string} text - Full PDF text
 * @param {string} dateHeader - Date header to find tasks for
 * @returns {Array} Array of task objects
 */
function extractTasks(text, dateHeader) {
  const tasks = [];
  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line);

  // Find the date header position
  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(dateHeader)) {
      startIdx = i;
      break;
    }
  }

  if (startIdx === -1) return tasks;

  // Look for task entries after the Daily Summary
  let inTaskSection = false;
  let currentTask = null;

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i];

    // Stop if we hit the next day
    if (
      i > startIdx &&
      line.match(
        /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),\s*[A-Za-z]+\s+\d/
      )
    ) {
      break;
    }

    // Detect start of task table
    if (
      (line.includes('Task') && line.includes('Project')) ||
      (line.includes('Start') && line.includes('End'))
    ) {
      inTaskSection = true;
      continue;
    }

    if (inTaskSection && line) {
      // Parse task rows - they typically span multiple lines
      // Line 1: Task name
      // Line 2: Project + rate
      // Line 3: Times
      // Line 4: Duration + value

      // Check if this is a task name (not a project line, not a time line)
      const isProjectLine =
        line.includes('Product and Design') || line.includes('$100/hr');
      const isTimeLine = line.match(/^\d{1,2}:\d{2}\s*[AP]M/);
      const isDurationLine =
        line.match(/^\d+:\d+$/) || line.match(/^\d+\.\d+h$/);
      const isValueLine = line.match(/^\$[\d,.]+$/);

      if (
        !isProjectLine &&
        !isTimeLine &&
        !isDurationLine &&
        !isValueLine &&
        line.length > 2
      ) {
        // This is likely a task name
        if (currentTask && currentTask.name) {
          tasks.push(currentTask);
        }
        currentTask = {
          name: line,
          project: '',
          startTime: '',
          endTime: '',
          duration: '',
          value: ''
        };
      } else if (currentTask) {
        if (isProjectLine) {
          // Extract project name (without rate)
          const projectMatch = line.match(/^(.+?)\s*\$\d+\/hr/);
          if (projectMatch) {
            currentTask.project = projectMatch[1].trim();
          } else {
            currentTask.project = line;
          }
        } else if (isTimeLine) {
          // Parse times
          const times = line.match(/(\d{1,2}:\d{2}\s*[AP]M)/g);
          if (times && times.length >= 2) {
            currentTask.startTime = times[0];
            currentTask.endTime = times[1];
          }
        } else if (isDurationLine) {
          currentTask.duration = line;
        } else if (isValueLine) {
          currentTask.value = line;
        }
      }
    }
  }

  // Add the last task
  if (currentTask && currentTask.name) {
    tasks.push(currentTask);
  }

  return tasks;
}

/**
 * Groups days by week (Sunday to Saturday)
 * @param {Array} days - Array of day objects
 * @returns {Array} Array of week objects
 */
export function groupByWeek(days) {
  const weeks = [];

  // Sort days by date (most recent first as requested)
  days.sort((a, b) => b.date - a.date);

  days.forEach(day => {
    const date = day.date;
    const dayOfWeek = date.getDay(); // 0 = Sunday, 6 = Saturday

    // Calculate the Sunday of this week
    const sunday = new Date(date);
    sunday.setDate(date.getDate() - dayOfWeek);
    sunday.setHours(0, 0, 0, 0);

    // Calculate the Saturday of this week
    const saturday = new Date(sunday);
    saturday.setDate(sunday.getDate() + 6);
    saturday.setHours(23, 59, 59, 999);

    // Find or create week
    let week = weeks.find(w => w.startDate.getTime() === sunday.getTime());

    if (!week) {
      week = {
        startDate: sunday,
        endDate: saturday,
        days: [],
        totalHours: 0,
        totalTasks: 0,
        projects: new Set(),
        billableHours: 0,
        nonBillableHours: 0,
        revenue: 0
      };
      weeks.push(week);
    }

    week.days.push(day);
    week.totalHours += day.totalHours || 0;
    week.billableHours += day.billableHours || 0;
    week.nonBillableHours += day.nonBillableHours || 0;
    week.revenue += day.revenue || 0;
    week.totalTasks += day.tasks.length;

    // Collect unique projects from tasks
    day.tasks.forEach(task => {
      if (task.project) {
        week.projects.add(task.project);
      }
    });
  });

  // Sort weeks by start date (most recent first)
  weeks.sort((a, b) => b.startDate - a.startDate);

  // Convert projects Set to Array
  weeks.forEach(week => {
    week.projects = Array.from(week.projects);
  });

  return weeks;
}
