import { generateMarkdown } from '../src/markdownGenerator.js';

function makeSampleData() {
  const dayWithMarkdown = {
    date: new Date('2026-01-23'),
    dayOfWeek: 'Friday',
    startTime: '09:00',
    endTime: '17:00',
    totalHours: 8,
    billableHours: 6,
    nonBillableHours: 2,
    revenue: 600,
    tasks: [
      { name: 'Implement feature X', duration: '4h', project: 'ProjectA' }
    ],
    // Multi-line markdown summary with lists and code fence
    summary: `- Completed API endpoints\n- Updated README\n\n\`\`\`js\nconsole.log('hello world');\n\`\`\`\n\nSee [ticket #123](https://example.com/tickets/123)`
  };

  const week = {
    startDate: new Date('2026-01-19'),
    endDate: new Date('2026-01-25'),
    totalHours: 8,
    billableHours: 6,
    nonBillableHours: 2,
    revenue: 600,
    totalTasks: 1,
    projects: ['ProjectA'],
    days: [dayWithMarkdown]
  };

  return [week];
}

function runTest() {
  const weeks = makeSampleData();
  const md = generateMarkdown(weeks, { includeDailySummaries: true });

  console.log('Generated Markdown:\n');
  console.log(md);

  // Check that the markdown summary block appears as a raw block (preserve list and code fence)
  const hasListItem = md.includes('- Completed API endpoints');
  const hasCodeFence = md.includes('```js');
  const hasLink = md.includes('[ticket #123]');

  if (hasListItem && hasCodeFence && hasLink) {
    console.log('\n✓ Markdown summary preserved as block. Test passed.');
    process.exit(0);
  } else {
    console.error('\n✗ Markdown summary NOT preserved correctly. Test failed.');
    if (!hasListItem) console.error(' - Missing list item');
    if (!hasCodeFence) console.error(' - Missing code fence');
    if (!hasLink) console.error(' - Missing link');
    process.exit(1);
  }
}

runTest();
