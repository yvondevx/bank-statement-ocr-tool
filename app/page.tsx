'use client';

import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { GoogleGenAI, Type } from '@google/genai';
import Papa from 'papaparse';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  Upload, 
  FileText, 
  Download, 
  Loader2, 
  AlertCircle, 
  CheckCircle2,
  Table as TableIcon,
  Trash2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';

// --- Types ---

interface Transaction {
  date: string;
  description: string;
  amount: number;
  type: 'credit' | 'debit';
  category: string;
  balance?: number;
}

interface ExtractionResult {
  bankName: string;
  accountNumber: string;
  statementPeriod: string;
  transactions: Transaction[];
}

// --- Constants ---

const MODEL_NAME = 'gemini-3-flash-preview';

const SAMPLE_RESULT: ExtractionResult = {
  bankName: "Global Trust Bank",
  accountNumber: "**** 4589",
  statementPeriod: "March 2026",
  transactions: [
    { date: "2026-03-01", description: "Monthly Salary Deposit", amount: 4500.00, type: "credit", category: "Income", balance: 5200.00 },
    { date: "2026-03-03", description: "Central City Rent", amount: 1200.00, type: "debit", category: "Housing", balance: 4000.00 },
    { date: "2026-03-05", description: "Whole Foods Market", amount: 156.40, type: "debit", category: "Groceries", balance: 3843.60 },
    { date: "2026-03-07", description: "Netflix Subscription", amount: 15.99, type: "debit", category: "Entertainment", balance: 3827.61 },
    { date: "2026-03-10", description: "Shell Gas Station", amount: 45.00, type: "debit", category: "Transport", balance: 3782.61 },
    { date: "2026-03-12", description: "Amazon.com Purchase", amount: 89.99, type: "debit", category: "Shopping", balance: 3692.62 },
    { date: "2026-03-15", description: "Freelance Payment", amount: 850.00, type: "credit", category: "Income", balance: 4542.62 },
    { date: "2026-03-18", description: "Starbucks Coffee", amount: 6.50, type: "debit", category: "Dining", balance: 4536.12 },
    { date: "2026-03-20", description: "Utility Bill - Electric", amount: 112.30, type: "debit", category: "Utilities", balance: 4423.82 },
    { date: "2026-03-22", description: "Gym Membership", amount: 50.00, type: "debit", category: "Health", balance: 4373.82 }
  ]
};

// --- Components ---

export default function BankStatementOCR() {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractionResult | null>(null);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      setFile(acceptedFiles[0]);
      setError(null);
      setResult(null);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
    },
    multiple: false,
  });

  const processFile = async () => {
    if (!file) return;

    setIsProcessing(true);
    setError(null);

    try {
      const base64Data = await fileToBase64(file);
      const mimeType = file.type;

      const ai = new GoogleGenAI({ apiKey: process.env.NEXT_PUBLIC_GEMINI_API_KEY! });
      
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: [
          {
            parts: [
              {
                text: `Extract all transaction data from this bank statement. 
                Return the data in a structured JSON format. 
                Include the bank name, account number, statement period, and a list of transactions.
                Each transaction should have: date, description, amount (as a number), type (credit or debit), and category.
                If balance is available for each transaction, include it too.`,
              },
              {
                inlineData: {
                  data: base64Data.split(',')[1],
                  mimeType: mimeType,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              bankName: { type: Type.STRING },
              accountNumber: { type: Type.STRING },
              statementPeriod: { type: Type.STRING },
              transactions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    date: { type: Type.STRING },
                    description: { type: Type.STRING },
                    amount: { type: Type.NUMBER },
                    type: { type: Type.STRING, enum: ['credit', 'debit'] },
                    category: { type: Type.STRING },
                    balance: { type: Type.NUMBER },
                  },
                  required: ['date', 'description', 'amount', 'type', 'category'],
                },
              },
            },
            required: ['bankName', 'transactions'],
          },
        },
      });

      const text = response.text;
      if (!text) throw new Error('No response from AI');

      const parsedResult = JSON.parse(text) as ExtractionResult;
      setResult(parsedResult);
    } catch (err: any) {
      console.error('OCR Error:', err);
      setError(err.message || 'Failed to process the bank statement. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const downloadCSV = () => {
    if (!result) return;

    const csvData = result.transactions.map(t => ({
      Date: t.date,
      Description: t.description,
      Amount: t.amount,
      Type: t.type,
      Category: t.category,
      Balance: t.balance || '',
    }));

    const csv = Papa.unparse(csvData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `bank_statement_${result.bankName.replace(/\s+/g, '_').toLowerCase()}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (error) => reject(error);
    });
  };

  const reset = () => {
    setFile(null);
    setResult(null);
    setError(null);
  };

  const loadSample = () => {
    setIsProcessing(true);
    setTimeout(() => {
      setResult(SAMPLE_RESULT);
      setIsProcessing(false);
    }, 1500);
  };

  const downloadSamplePDF = () => {
    const doc = new jsPDF();
    
    // Header
    doc.setFontSize(22);
    doc.text("Global Trust Bank", 14, 20);
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text("123 Financial District, New York, NY 10001", 14, 28);
    
    // Account Info
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.text("Statement of Account", 14, 45);
    doc.setFontSize(10);
    doc.text(`Account Number: ${SAMPLE_RESULT.accountNumber}`, 14, 52);
    doc.text(`Statement Period: ${SAMPLE_RESULT.statementPeriod}`, 14, 58);
    
    // Table
    const tableData = SAMPLE_RESULT.transactions.map(t => [
      t.date,
      t.description,
      t.category,
      t.type === 'credit' ? `+$${t.amount.toFixed(2)}` : `-$${t.amount.toFixed(2)}`,
      t.balance ? `$${t.balance.toFixed(2)}` : '-'
    ]);

    autoTable(doc, {
      startY: 70,
      head: [['Date', 'Description', 'Category', 'Amount', 'Balance']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [0, 0, 0] },
      styles: { fontSize: 9 }
    });

    doc.save("sample_bank_statement.pdf");
  };

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#1a1a1a] font-sans selection:bg-black selection:text-white">
      <div className="max-w-6xl mx-auto px-4 py-12 md:py-20">
        {/* Header */}
        <header className="mb-16 flex flex-col md:flex-row md:items-end justify-between gap-8">
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black text-white text-[10px] font-bold uppercase tracking-widest mb-4">
              AI-Powered Extraction
            </div>
            <h1 className="text-5xl md:text-6xl font-light tracking-tight mb-4 leading-tight">
              Bank Statement <br />
              <span className="font-semibold italic serif">OCR Tool</span>
            </h1>
            <p className="text-lg text-muted-foreground max-w-md leading-relaxed">
              Transform static bank statements into actionable data. 
              Secure, precise, and ready for your spreadsheet.
            </p>
          </motion.div>

          {result && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex flex-col gap-3"
            >
              <button
                onClick={downloadCSV}
                className="group flex items-center justify-center gap-3 bg-black text-white px-8 py-4 rounded-full hover:bg-[#333] transition-all shadow-xl hover:shadow-2xl active:scale-95"
              >
                <Download size={20} className="group-hover:translate-y-0.5 transition-transform" />
                <span className="font-medium">Export to CSV</span>
              </button>
              <button 
                onClick={reset}
                className="text-sm text-center text-muted-foreground hover:text-black transition-colors"
              >
                Upload another file
              </button>
            </motion.div>
          )}
        </header>

        <main>
          <AnimatePresence mode="wait">
            {/* Upload Section */}
            {!result ? (
              <motion.div 
                key="upload"
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -30 }}
                transition={{ duration: 0.5 }}
                className="bg-white p-1 md:p-2 rounded-[2.5rem] shadow-2xl shadow-black/5 border border-white/50 backdrop-blur-sm"
              >
                <div className="p-6 md:p-12">
                  <div
                    {...getRootProps()}
                    className={cn(
                      "relative group border-2 border-dashed rounded-[2rem] p-12 md:p-20 flex flex-col items-center justify-center transition-all duration-500",
                      isDragActive ? "border-black bg-gray-50 scale-[0.99]" : "border-gray-200 hover:border-black/20 hover:bg-gray-50/50",
                      file ? "bg-gray-50/80 border-solid border-black/10" : ""
                    )}
                  >
                    <input {...getInputProps()} />
                    
                    {file ? (
                      <div className="flex flex-col items-center text-center">
                        <motion.div 
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="w-24 h-24 bg-black text-white rounded-3xl flex items-center justify-center mb-6 shadow-2xl"
                        >
                          <FileText size={40} />
                        </motion.div>
                        <h3 className="font-semibold text-2xl mb-2">{file.name}</h3>
                        <p className="text-muted-foreground mb-8">Ready for extraction • {(file.size / 1024 / 1024).toFixed(2)} MB</p>
                        
                        {!isProcessing && (
                          <div className="flex gap-4">
                            <button 
                              onClick={(e) => { e.stopPropagation(); reset(); }}
                              className="px-6 py-3 text-sm font-semibold text-red-600 hover:bg-red-50 rounded-2xl transition-all"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); processFile(); }}
                              className="bg-black text-white px-10 py-3 rounded-2xl font-semibold hover:shadow-lg transition-all active:scale-95"
                            >
                              Start AI Analysis
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center text-center">
                        <div className="w-20 h-20 bg-gray-100 rounded-3xl flex items-center justify-center mb-6 text-gray-400 group-hover:text-black group-hover:bg-gray-200 transition-all duration-500">
                          <Upload size={32} />
                        </div>
                        <h3 className="text-2xl font-semibold mb-2">Drop statement here</h3>
                        <p className="text-muted-foreground max-w-xs">
                          Upload your PDF or scanned image. We&apos;ll handle the rest.
                        </p>
                        <div className="mt-8 flex gap-2 text-[10px] font-bold uppercase tracking-widest text-gray-400">
                          <span>PDF</span>
                          <span>•</span>
                          <span>JPG</span>
                          <span>•</span>
                          <span>PNG</span>
                        </div>
                      </div>
                    )}

                    {!file && !isProcessing && (
                      <div className="absolute bottom-8 left-0 right-0 flex flex-col items-center gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); loadSample(); }}
                          className="text-xs font-bold uppercase tracking-widest text-black/40 hover:text-black transition-colors"
                        >
                          Try with sample data
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); downloadSamplePDF(); }}
                          className="text-[10px] font-bold uppercase tracking-widest text-black/20 hover:text-black transition-colors flex items-center gap-1"
                        >
                          <Download size={10} />
                          Download Sample PDF
                        </button>
                      </div>
                    )}

                    {isProcessing && (
                      <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="absolute inset-0 bg-white/80 backdrop-blur-md rounded-[2rem] flex flex-col items-center justify-center z-10"
                      >
                        <div className="relative">
                          <Loader2 className="animate-spin text-black mb-6" size={60} strokeWidth={1.5} />
                          <motion.div 
                            animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0.6, 0.3] }}
                            transition={{ repeat: Infinity, duration: 2 }}
                            className="absolute inset-0 bg-black/5 rounded-full blur-2xl"
                          />
                        </div>
                        <p className="text-xl font-semibold tracking-tight">Extracting Data</p>
                        <p className="text-sm text-muted-foreground mt-2 animate-pulse">Our AI is reading your transactions...</p>
                      </motion.div>
                    )}
                  </div>

                  {error && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="mt-8 p-5 bg-red-50 border border-red-100 rounded-[1.5rem] flex items-start gap-4 text-red-800 shadow-sm"
                    >
                      <AlertCircle className="shrink-0 mt-1" size={20} />
                      <div>
                        <p className="font-semibold text-sm">Extraction failed</p>
                        <p className="text-sm opacity-80 mt-1">{error}</p>
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* How it works */}
                <div className="bg-gray-50/50 p-10 rounded-b-[2.5rem] border-t border-gray-100 grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div className="space-y-2">
                    <div className="w-8 h-8 bg-white rounded-lg shadow-sm flex items-center justify-center text-xs font-bold border border-gray-100">01</div>
                    <h4 className="font-semibold">Upload</h4>
                    <p className="text-xs text-muted-foreground leading-relaxed">Securely upload your bank statement in PDF or image format.</p>
                  </div>
                  <div className="space-y-2">
                    <div className="w-8 h-8 bg-white rounded-lg shadow-sm flex items-center justify-center text-xs font-bold border border-gray-100">02</div>
                    <h4 className="font-semibold">Analyze</h4>
                    <p className="text-xs text-muted-foreground leading-relaxed">Gemini AI identifies dates, descriptions, and amounts automatically.</p>
                  </div>
                  <div className="space-y-2">
                    <div className="w-8 h-8 bg-white rounded-lg shadow-sm flex items-center justify-center text-xs font-bold border border-gray-100">03</div>
                    <h4 className="font-semibold">Export</h4>
                    <p className="text-xs text-muted-foreground leading-relaxed">Review the extracted data in a clean table and download as CSV.</p>
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="results"
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-8"
              >
                {/* Summary Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {[
                    { label: 'Bank Institution', value: result.bankName, icon: <CheckCircle2 size={16} className="text-green-500" /> },
                    { label: 'Account Reference', value: result.accountNumber || 'Not detected' },
                    { label: 'Statement Period', value: result.statementPeriod || 'Not detected' }
                  ].map((card, i) => (
                    <div key={i} className="bg-white p-8 rounded-[2rem] shadow-sm border border-gray-100 group hover:shadow-md transition-all duration-500">
                      <div className="flex items-center justify-between mb-4">
                        <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">{card.label}</p>
                        {card.icon}
                      </div>
                      <p className="text-2xl font-light tracking-tight truncate">{card.value}</p>
                    </div>
                  ))}
                </div>

                {/* Table Container */}
                <div className="bg-white rounded-[2.5rem] shadow-xl shadow-black/5 border border-gray-100 overflow-hidden">
                  <div className="px-10 py-8 border-b border-gray-50 flex items-center justify-between bg-gray-50/30">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-black text-white rounded-xl flex items-center justify-center">
                        <TableIcon size={20} />
                      </div>
                      <div>
                        <h2 className="font-semibold text-lg">Extracted Transactions</h2>
                        <p className="text-xs text-muted-foreground">{result.transactions.length} items found</p>
                      </div>
                    </div>
                  </div>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-gray-50/50">
                          <th className="pl-10 pr-6 py-5 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Date</th>
                          <th className="px-6 py-5 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Description</th>
                          <th className="px-6 py-5 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Category</th>
                          <th className="px-6 py-5 text-[10px] font-bold text-muted-foreground uppercase tracking-widest text-right">Amount</th>
                          <th className="pl-6 pr-10 py-5 text-[10px] font-bold text-muted-foreground uppercase tracking-widest text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {result.transactions.map((t, i) => (
                          <tr key={i} className="hover:bg-gray-50/50 transition-colors group">
                            <td className="pl-10 pr-6 py-6 text-sm font-medium text-gray-400 tabular-nums">{t.date}</td>
                            <td className="px-6 py-6 text-sm font-medium max-w-md truncate group-hover:text-black transition-colors">{t.description}</td>
                            <td className="px-6 py-6">
                              <span className="inline-flex items-center px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-gray-100 text-gray-600 border border-gray-200/50">
                                {t.category}
                              </span>
                            </td>
                            <td className={cn(
                              "px-6 py-6 text-sm font-bold text-right tabular-nums",
                              t.type === 'credit' ? "text-green-600" : "text-red-600"
                            )}>
                              {t.type === 'credit' ? '+' : '-'}${Math.abs(t.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </td>
                            <td className="pl-6 pr-10 py-6 text-sm font-medium text-right text-gray-300 tabular-nums">
                              {t.balance ? `$${t.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Footer */}
        <footer className="mt-24 pt-12 border-t border-gray-200 flex flex-col md:flex-row items-center justify-between gap-6 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            <span>AI Processing Active</span>
          </div>
          <p>&copy; {new Date().getFullYear()} Bank Statement OCR Tool. Built for precision.</p>
          <div className="flex gap-6">
            <a href="#" className="hover:text-black transition-colors">Privacy</a>
            <a href="#" className="hover:text-black transition-colors">Terms</a>
          </div>
        </footer>
      </div>
    </div>
  );
}
