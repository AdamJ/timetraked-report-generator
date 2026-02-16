import PDFDocument from 'pdfkit';
import { generateWeeklySummary } from './summaryGenerator.js';

/**
 * Generates a PDF summary from weekly data
 * @param {Array} weeks - Array of week objects
 * @param {Object} options - Configuration options
 * @returns {PDFDocument} PDF document stream
 */
export function generatePDF(weeks, options = {}) {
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
  const doc = new PDFDocument({
    size: 'LETTER',
    margins: {
      top: 50,
      bottom: 50,
      left: 50,
      right: 50
    }
  });

  // Add title
  doc
    .fontSize(24)
    .font('Helvetica-Bold')
    .text("Adam Jolicoeur's Weekly Work Summary", { align: 'center' });

  doc.moveDown(0.5);

  doc
    .fontSize(10)
    .font('Helvetica')
    .text(
      `Generated on ${new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })}`,
      { align: 'center' }
    );

  doc.moveDown(1);
  addHorizontalLine(doc);
  doc.moveDown(1);

  if (weeks.length === 0) {
    doc.fontSize(12).font('Helvetica-Oblique').text('No work entries found.');
    doc.end();
    return doc;
  }

  // Add each week
  weeks.forEach((week, index) => {
    if (index > 0) {
      doc.addPage();
    }
    addWeekSection(doc, week, index, includeDailySummaries, includeStats);
  });

  // Add overall summary on new page
  doc.addPage();
  addOverallSummary(doc, weeks, includeStats);

  doc.end();
  return doc;
}

/**
 * Adds a week section to the PDF
 * @param {PDFDocument} doc - PDF document
 * @param {Object} week - Week object
 * @param {number} index - Week index
 * @param {boolean} includeDailySummaries - Whether to include daily summaries
 */
function addWeekSection(doc, week, index, includeDailySummaries, includeStats) {
  const startDate = formatDate(week.startDate);
  const endDate = formatDate(week.endDate);

  // Week header
  doc
    .fontSize(18)
    .font('Helvetica-Bold')
    .text(`Week ${index + 1}: ${startDate} - ${endDate}`);

  doc.moveDown(1);

  // Combined weekly summary
  const weeklySummary = generateWeeklySummary(week);

  if (weeklySummary.bullets.length > 0 || weeklySummary.paragraph) {
    doc.fontSize(12).font('Helvetica-Bold').text('Summary');

    doc.moveDown(0.5);

    doc.fontSize(10).font('Helvetica');

    // Add bullet points
    weeklySummary.bullets.forEach(bullet => {
      // Parse markdown bold syntax
      const parts = bullet.split(/\*\*(.*?)\*\*/g);
      let isFirst = true;
      parts.forEach((part, i) => {
        if (i % 2 === 0) {
          // Regular text
          doc.font('Helvetica').text(isFirst ? `• ${part}` : part, {
            continued: i < parts.length - 1
          });
        } else {
          // Bold text
          doc
            .font('Helvetica-Bold')
            .text(part, { continued: i < parts.length - 1 });
        }
        isFirst = false;
      });
      doc.moveDown(0.3);
    });

    // Add paragraph if exists
    if (weeklySummary.paragraph) {
      doc.moveDown(0.3);
      doc.font('Helvetica').text(weeklySummary.paragraph, {
        width: 500,
        align: 'left'
      });
      doc.moveDown(0.5);
    }

    doc.moveDown(0.5);
    addHorizontalLine(doc);
    doc.moveDown(1);
  }

  // Week statistics box
  doc.fontSize(12).font('Helvetica-Bold').text('Statistics');

  doc.moveDown(0.5);

  doc.fontSize(10).font('Helvetica');

  const statsData = [];
  statsData.push(`Total Hours: ${week.totalHours.toFixed(2)} hours`);
  if (includeStats.billable)
    statsData.push(`Billable Hours: ${week.billableHours.toFixed(2)} hours`);
  if (includeStats.nonBillable)
    statsData.push(
      `Non-Billable Hours: ${week.nonBillableHours.toFixed(2)} hours`
    );
  if (includeStats.revenue)
    statsData.push(`Revenue: $${week.revenue.toFixed(2)}`);
  statsData.push(`Total Tasks: ${week.totalTasks}`);

  if (includeStats.projects && week.projects.length > 0) {
    const projects = includeStats.projectRate
      ? week.projects
      : week.projects.map(p => p.replace(/\s*\(\$[^)]*\/hour\)/, ''));
    statsData.push(`Projects: ${projects.join(', ')}`);
  }

  statsData.forEach(line => doc.text(`• ${line}`));

  doc.moveDown(1);
  addHorizontalLine(doc);
  doc.moveDown(1);

  // Daily breakdown (optional)
  if (includeDailySummaries) {
    doc
      .fontSize(14)
      .font('Helvetica-Bold')
      .text(`Daily Breakdown: Week ${index + 1}`);

    doc.moveDown(0.5);
  }

  // Sort days within the week (most recent first)
  const sortedDays = [...week.days].sort((a, b) => b.date - a.date);

  if (includeDailySummaries) {
    sortedDays.forEach((day, dayIndex) => {
      if (doc.y > 650) {
        doc.addPage();
      }

      addDaySection(doc, day, includeStats);

      if (dayIndex < sortedDays.length - 1) {
        doc.moveDown(0.5);
      }
    });
  }
}

/**
 * Adds a day section to the PDF
 * @param {PDFDocument} doc - PDF document
 * @param {Object} day - Day object
 */
function addDaySection(
  doc,
  day,
  includeStats = {
    revenue: true,
    projectRate: true,
    projects: true,
    billable: true,
    nonBillable: true
  }
) {
  doc
    .fontSize(12)
    .font('Helvetica-Bold')
    .text(`${day.dayOfWeek}, ${formatDate(day.date)}`);

  doc.moveDown(0.3);

  doc.fontSize(10).font('Helvetica');

  if (day.startTime && day.endTime) {
    doc.text(
      `Time: ${day.startTime} - ${day.endTime} (${day.totalHours.toFixed(2)} hours)`
    );
  }

  doc.moveDown(0.3);

  if (day.summary) {
    doc
      .font('Helvetica-Bold')
      .text('Summary: ', { continued: true })
      .font('Helvetica')
      .text(day.summary, {
        width: 500,
        align: 'left'
      });
  }

  doc.moveDown(0.3);

  doc.font('Helvetica-Bold').text('Stats:', { continued: false });

  if (includeStats.billable)
    doc
      .font('Helvetica')
      .text(`  • Billable: ${day.billableHours.toFixed(2)} hours`);
  if (includeStats.nonBillable)
    doc
      .font('Helvetica')
      .text(`  • Non-Billable: ${day.nonBillableHours.toFixed(2)} hours`);
  if (includeStats.revenue)
    doc.font('Helvetica').text(`  • Revenue: $${day.revenue.toFixed(2)}`);

  if (day.tasks.length > 0) {
    doc.moveDown(0.3);
    doc.font('Helvetica-Bold').text('Tasks:');

    day.tasks.forEach(task => {
      const projectName = includeStats.projectRate
        ? task.project
        : task.project.replace(/\s*\(\$[^)]*\/hour\)/, '');
      const suffix = includeStats.projects ? ` - ${projectName}` : '';
      doc
        .font('Helvetica')
        .text(`  • ${task.name} (${task.duration})${suffix}`);
    });
  }

  doc.moveDown(0.5);
}

/**
 * Adds overall summary section to the PDF
 * @param {PDFDocument} doc - PDF document
 * @param {Array} weeks - Array of week objects
 */
function addOverallSummary(
  doc,
  weeks,
  includeStats = {
    revenue: true,
    projectRate: true,
    projects: true,
    billable: true,
    nonBillable: true
  }
) {
  doc
    .fontSize(18)
    .font('Helvetica-Bold')
    .text('Overall Summary', { align: 'center' });

  doc.moveDown(1);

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

  doc.fontSize(12).font('Helvetica');

  const summaryData = [];
  summaryData.push(`Total Weeks: ${weeks.length}`);
  summaryData.push(`Total Hours: ${totalHours.toFixed(2)} hours`);
  if (includeStats.billable)
    summaryData.push(`Total Billable: ${totalBillable.toFixed(2)} hours`);
  if (includeStats.nonBillable)
    summaryData.push(
      `Total Non-Billable: ${totalNonBillable.toFixed(2)} hours`
    );
  if (includeStats.revenue)
    summaryData.push(`Total Revenue: $${totalRevenue.toFixed(2)}`);
  summaryData.push(`Total Tasks: ${totalTasks}`);

  if (includeStats.projects && allProjects.size > 0) {
    const projects = Array.from(allProjects).map(p =>
      includeStats.projectRate ? p : p.replace(/\s*\(\$[^)]*\/hour\)/, '')
    );
    summaryData.push(`Projects Worked On: ${projects.join(', ')}`);
  }

  summaryData.forEach(line => {
    doc.text(`• ${line}`);
    doc.moveDown(0.3);
  });

  doc.moveDown(2);

  addHorizontalLine(doc);

  doc.moveDown(0.5);

  doc
    .fontSize(8)
    .font('Helvetica-Oblique')
    .text('Generated for Adam Jolicoeur using the Weekly Summary Generator', {
      align: 'center'
    });
}

/**
 * Adds a horizontal line to the PDF
 * @param {PDFDocument} doc - PDF document
 */
function addHorizontalLine(doc) {
  const y = doc.y;
  doc.moveTo(50, y).lineTo(562, y).stroke();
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
