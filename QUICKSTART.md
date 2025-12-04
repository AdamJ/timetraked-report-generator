# Quick Start Guide

## Getting Started in 3 Steps

### 1. Install Dependencies

```bash
npm install
```

### 2. Start the Server

```bash
npm start
```

The server will start on [http://localhost:3000](http://localhost:3000)

### 3. Upload Your PDF

Open your browser and navigate to `http://localhost:3000`, then:

1. Drag and drop your time tracking PDF onto the upload area (or click to browse)
2. Wait for the PDF to be processed
3. View the weekly summary statistics
4. Download your summary as Markdown or PDF

## What Happens Behind the Scenes

1. **PDF Upload**: Your PDF is securely uploaded to the server
2. **Parsing**: The system extracts all daily entries including:
   - Dates and times
   - Task descriptions
   - Hours worked (billable and non-billable)
   - Revenue
   - Project names
3. **Week Grouping**: Entries are organized into weeks (Sunday-Saturday)
4. **Summary Generation**: Creates formatted output with:
   - Weekly statistics
   - Daily breakdowns
   - Overall totals
5. **Download**: Generates your choice of Markdown or PDF format

## Testing the Parser

If you want to test the PDF parsing logic separately:

```bash
node test/testParser.js path/to/your/pdf.pdf
```

This will show you:

- Number of days parsed
- Tasks found per day
- Week groupings
- A preview of the generated markdown

## Troubleshooting

**PDF not parsing correctly?**

- Ensure your PDF matches the expected format (see README.md)
- Check the console logs for error messages
- The PDF should have clear date headers like "Wednesday, December 3, 2025"

**Server not starting?**

- Make sure port 3000 is available
- Check that all dependencies are installed
- Look for error messages in the terminal

**File upload failing?**

- Maximum file size is 10MB
- Only PDF files are accepted
- Make sure the file isn't corrupted

## Next Steps

- Customize the output formats in [src/markdownGenerator.js](src/markdownGenerator.js) and [src/pdfGenerator.js](src/pdfGenerator.js)
- Modify the parsing logic in [src/pdfParser.js](src/pdfParser.js) if your PDF format differs
- Update the styling in [public/index.html](public/index.html) to match your brand

## Support

If you encounter issues, check:

1. The browser console for client-side errors
2. The server terminal for backend errors
3. That your PDF format matches the expected structure
