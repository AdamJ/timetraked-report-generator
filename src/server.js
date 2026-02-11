import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { parsePDF, groupByWeek } from './pdfParser.js';
import { generateMarkdown } from './markdownGenerator.js';
import { generatePDF } from './pdfGenerator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  }
});

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.post('/api/upload', upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    // Log file info for debugging
    console.log(`Processing PDF: ${req.file.originalname}, size: ${(req.file.size / 1024).toFixed(2)}KB`);

    // Add timeout protection for PDF parsing
    const parseWithTimeout = (buffer, timeoutMs = 30000) => {
      return Promise.race([
        parsePDF(buffer),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('PDF parsing timeout - file may be too large or complex')), timeoutMs)
        )
      ]);
    };

    // Parse the PDF with timeout
    const days = await parseWithTimeout(req.file.buffer);

    if (!days || days.length === 0) {
      console.log('No valid entries found in PDF');
      return res.status(400).json({
        error: 'No valid entries found in PDF. Please check the PDF format.'
      });
    }

    console.log(`Successfully parsed ${days.length} day(s)`);

    // Group by week
    const weeks = groupByWeek(days);

    // Return the structured data
    res.json({
      success: true,
      weeks: weeks.map(week => ({
        startDate: week.startDate,
        endDate: week.endDate,
        totalHours: week.totalHours,
        billableHours: week.billableHours,
        nonBillableHours: week.nonBillableHours,
        revenue: week.revenue,
        totalTasks: week.totalTasks,
        projects: week.projects,
        daysCount: week.days.length
      })),
      totalWeeks: weeks.length,
      message: `Successfully parsed ${days.length} day(s) into ${weeks.length} week(s)`
    });

    // Store the parsed data in memory for download requests
    // In production, you'd want to use a proper session store or cache
    app.locals.lastParsedWeeks = weeks;
  } catch (error) {
    console.error('Error processing PDF:', error);
    console.error('Error stack:', error.stack);

    // Ensure we always send a JSON response
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Failed to process PDF',
        details: error.message
      });
    }
  }
});

app.get('/api/download/markdown', (req, res) => {
  try {
    const weeks = app.locals.lastParsedWeeks;

    if (!weeks || weeks.length === 0) {
      return res.status(400).json({
        error: 'No data available. Please upload a PDF first.'
      });
    }

    // Get configuration from query params
    const includeDailySummaries = req.query.includeDailySummaries !== 'false';
    const includeRevenue = req.query.includeRevenue !== 'false';
    const includeProjectRate = req.query.includeProjectRate !== 'false';
    const includeProjects = req.query.includeProjects !== 'false';
    const includeBillable = req.query.includeBillable !== 'false';
    const includeNonBillable = req.query.includeNonBillable !== 'false';

    const markdown = generateMarkdown(weeks, {
      includeDailySummaries,
      includeStats: {
        revenue: includeRevenue,
        projectRate: includeProjectRate,
        projects: includeProjects,
        billable: includeBillable,
        nonBillable: includeNonBillable
      }
    });

    res.setHeader('Content-Type', 'text/markdown');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="weekly-summary.md"'
    );
    res.send(markdown);
  } catch (error) {
    console.error('Error generating markdown:', error);
    res.status(500).json({
      error: 'Failed to generate markdown',
      details: error.message
    });
  }
});

app.get('/api/download/pdf', (req, res) => {
  try {
    const weeks = app.locals.lastParsedWeeks;

    if (!weeks || weeks.length === 0) {
      return res.status(400).json({
        error: 'No data available. Please upload a PDF first.'
      });
    }

    // Get configuration from query params
    const includeDailySummaries = req.query.includeDailySummaries !== 'false';
    const includeRevenue = req.query.includeRevenue !== 'false';
    const includeProjectRate = req.query.includeProjectRate !== 'false';
    const includeProjects = req.query.includeProjects !== 'false';
    const includeBillable = req.query.includeBillable !== 'false';
    const includeNonBillable = req.query.includeNonBillable !== 'false';

    const pdfDoc = generatePDF(weeks, {
      includeDailySummaries,
      includeStats: {
        revenue: includeRevenue,
        projectRate: includeProjectRate,
        projects: includeProjects,
        billable: includeBillable,
        nonBillable: includeNonBillable
      }
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="weekly-summary.pdf"'
    );

    pdfDoc.pipe(res);
  } catch (error) {
    console.error('Error generating PDF:', error);
    res.status(500).json({
      error: 'Failed to generate PDF',
      details: error.message
    });
  }
});

// Error handling middleware
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'File is too large. Maximum size is 10MB.'
      });
    }
  }

  res.status(500).json({
    error: error.message || 'An unexpected error occurred'
  });
});

const server = app.listen(PORT, () => {
  console.log(`Weekly Summary Generator running on http://localhost:${PORT}`);
  console.log(`Upload your PDF to generate weekly summaries`);
});

server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Error: Port ${PORT} is already in use.`);
    console.error('Please either:');
    console.error('  1. Stop the other process using this port, or');
    console.error('  2. Set a different port: PORT=3001 npm start');
    process.exit(1);
  } else {
    console.error('Server error:', error);
    process.exit(1);
  }
});
