import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../api/client";
import NoticeAlert from "../components/NoticeAlert";
import { formatCount, formatDatasetType } from "../utils/formatters";

// Simple CSV line parser that handles quoted commas (e.g. "Shoes, Red")
const parseCSVLine = (line) => {
    const values = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];

        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === "," && !inQuotes) {
            values.push(current.trim());
            current = "";
        } else {
            current += char;
        }
    }

    values.push(current.trim());
    return values;
};

// Format bytes to KB / MB cleanly
const formatFileSize = (bytes) => {
    const size = Number(bytes) || 0;
    if (size >= 1024 * 1024) {
        return `${(size / (1024 * 1024)).toFixed(2)} MB`;
    }
    return `${(size / 1024).toFixed(2)} KB`;
};

const UploadData = () => {
    const navigate = useNavigate();
    const fileInputRef = useRef(null);

    const [file, setFile] = useState(null);
    const [dragActive, setDragActive] = useState(false);
    const [error, setError] = useState("");
    const [successMessage, setSuccessMessage] = useState("");
    const [headers, setHeaders] = useState([]);
    const [previewRows, setPreviewRows] = useState([]);
    const [isLargeFile, setIsLargeFile] = useState(false);
    const [loading, setLoading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);

    const [imports, setImports] = useState([]);
    const [fetching, setFetching] = useState(false);
    const [fetchError, setFetchError] = useState("");
    const [deletingId, setDeletingId] = useState(null);

    // Get uploaded files
    const getImports = useCallback(async () => {
        try {
            setFetching(true);
            setFetchError("");

            const response = await apiClient.get("/api/imports");

            setImports(response.data.imports || []);

        } catch (err) {
            if (err.response?.status === 401) {
                navigate("/login");
                return;
            }

            setFetchError(
                err.response?.data?.message ||
                "Unable to load uploaded files. Please try again."
            );
        } finally {
            setFetching(false);
        }
    }, [navigate]);

    useEffect(() => {
        const timer = setTimeout(() => {
            getImports();
        }, 0);

        return () => clearTimeout(timer);
    }, [getImports]);

    // Read only the beginning of the selected CSV for fast preview (no freeze on large files)
    const handleFile = async (selectedFile) => {
        setError("");
        setSuccessMessage("");
        setHeaders([]);
        setPreviewRows([]);
        setIsLargeFile(false);
        setUploadProgress(0);

        if (!selectedFile) return;

        if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
            setError("Please select a valid CSV file.");
            setFile(null);
            return;
        }

        if (selectedFile.size === 0) {
            setError("The selected file is empty.");
            setFile(null);
            return;
        }

        if (selectedFile.size > 50 * 1024 * 1024) {
            setError("File exceeds the 50 MB upload limit.");
            setFile(null);
            return;
        }

        setFile(selectedFile);

        try {
            const previewByteLimit = 64 * 1024;
            setIsLargeFile(selectedFile.size > previewByteLimit);

            const sampleText = await selectedFile.slice(0, previewByteLimit).text();

            const lines = sampleText
                .replace(/^\uFEFF/, "")
                .split(/\r?\n/)
                .filter((line) => line.trim() !== "");

            if (lines.length < 2) {
                setError("Your CSV must contain column headers and at least one record.");
                setFile(null);
                return;
            }

            const csvHeaders = parseCSVLine(lines[0]);

            if (csvHeaders.some((item) => item === "")) {
                setError("CSV contains empty column names. Please check your header row.");
                setFile(null);
                return;
            }

            const uniqueHeaders = new Set(csvHeaders);
            if (uniqueHeaders.size !== csvHeaders.length) {
                setError("CSV contains duplicate column names. Please make each header unique.");
                setFile(null);
                return;
            }

            // Use up to 5 complete rows for preview (ignore last line if cut off by 64KB slice)
            const candidateLines = selectedFile.size > previewByteLimit && lines.length > 2
                ? lines.slice(1, -1)
                : lines.slice(1);

            const rows = candidateLines.slice(0, 5).map((line) => parseCSVLine(line));

            setHeaders(csvHeaders);
            setPreviewRows(rows);

        } catch {
            setError("Unable to read this file for preview. Please try again.");
            setFile(null);
        }
    };

    // Handle drag and drop
    const handleDrop = (event) => {
        event.preventDefault();
        setDragActive(false);
        handleFile(event.dataTransfer.files[0]);
    };

    // Remove selected file
    const removeFile = () => {
        setFile(null);
        setHeaders([]);
        setPreviewRows([]);
        setIsLargeFile(false);
        setUploadProgress(0);
        setError("");

        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    };

    // Upload CSV file
    const handleImport = async () => {
        if (!file) {
            setError("Please select a CSV file.");
            return;
        }

        try {
            setLoading(true);
            setError("");
            setSuccessMessage("");
            setUploadProgress(0);

            const formData = new FormData();
            formData.append("file", file);

            const response = await apiClient.post("/api/imports/csv", formData, {
                onUploadProgress: (progressEvent) => {
                    if (progressEvent.total) {
                        const percent = Math.round(
                            (progressEvent.loaded * 100) / progressEvent.total
                        );
                        setUploadProgress(percent);
                    }
                }
            });

            const data = response.data;
            const typeText = data.detectedType ? ` · detected as ${formatDatasetType(data.detectedType)}` : "";
            const currText = data.detectedCurrency ? ` · currency: ${data.detectedCurrency}` : "";
            setSuccessMessage(
                `${data.message} Imported ${formatCount(data.totalRecords, data.detectedCurrency)} records (${data.totalColumns} columns${typeText}${currText}) from "${data.fileName}".`
            );

            removeFile();
            getImports();

        } catch (err) {
            if (err.response?.status === 401) {
                navigate("/login");
                return;
            }

            setError(
                err.response?.data?.message ||
                "CSV upload failed. Please try again."
            );
        } finally {
            setLoading(false);
            setUploadProgress(0);
        }
    };

    // Delete an uploaded dataset
    const handleDeleteImport = async (item) => {
        const confirmed = window.confirm(
            `Delete "${item.fileName}" and all of its stored records? This cannot be undone.`
        );
        if (!confirmed) return;

        try {
            setDeletingId(item._id);
            setError("");
            setSuccessMessage("");
            const response = await apiClient.delete(`/api/imports/${item._id}`);
            setSuccessMessage(response.data.message || "Dataset deleted successfully.");
            getImports();
        } catch (err) {
            if (err.response?.status === 401) {
                navigate("/login");
                return;
            }
            setError(err.response?.data?.message || "Unable to delete dataset.");
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="min-h-screen bg-asphalt text-ink">
            {/* Header */}
            <header className="border-b border-line bg-charcoal sticky top-0 z-30">
                <div className="max-w-7xl mx-auto px-5 sm:px-8 h-20 flex items-center justify-between gap-4">
                    <button
                        onClick={() => navigate("/dashboard")}
                        className="flex items-center gap-3 text-left"
                    >
                        <div className="h-9 w-9 rounded-xl bg-amber-500 flex items-center justify-center text-charcoal font-black text-lg shrink-0">
                            P
                        </div>

                        <div>
                            <h1 className="text-lg font-bold tracking-tight leading-none">
                                ProductPulse <span className="text-amber-400">AI</span>
                            </h1>
                            <p className="text-[11px] text-ink-muted mt-1 hidden sm:block">
                                E-Commerce Intelligence Platform
                            </p>
                        </div>
                    </button>

                    <button
                        onClick={() => navigate("/dashboard")}
                        className="px-4 py-2 rounded-xl bg-surface hover:bg-surface-hover border border-line text-sm font-medium text-ink-secondary hover:text-amber-400 transition"
                    >
                        ← Back to Dashboard
                    </button>
                </div>
            </header>

            <main className="max-w-7xl mx-auto px-5 sm:px-8 py-10">
                {/* Page Heading */}
                <div className="mb-8">
                    <p className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-2">
                        Data Management
                    </p>

                    <h2 className="text-3xl md:text-4xl font-bold tracking-tight">
                        Upload Business Data
                    </h2>

                    <p className="text-sm text-ink-secondary mt-3 max-w-2xl leading-relaxed">
                        Upload your e-commerce CSV datasets (Orders, Order Items, Customers, Products, or Sales).
                        Each file is stored separately under its own dataset ID and linked exclusively to your account.
                    </p>
                </div>

                {/* Alerts */}
                <NoticeAlert
                    notice={successMessage}
                    type="success"
                    onClose={() => setSuccessMessage("")}
                />

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Upload Section */}
                    <div className="lg:col-span-2">
                        <div className="bg-card border border-line rounded-2xl p-6">
                            <div className="mb-6">
                                <h3 className="text-lg font-bold text-ink">
                                    Import CSV Dataset
                                </h3>

                                <p className="text-xs text-ink-secondary mt-1">
                                    Drag and drop or select a CSV file (up to 50 MB).
                                </p>
                            </div>

                            {/* Drop Area */}
                            <div
                                onDragOver={(event) => {
                                    event.preventDefault();
                                    setDragActive(true);
                                }}
                                onDragLeave={() => setDragActive(false)}
                                onDrop={handleDrop}
                                className={`border-2 border-dashed rounded-2xl p-10 text-center transition ${
                                    dragActive
                                        ? "border-amber-400 bg-amber-500/5"
                                        : "border-line-strong hover:border-amber-500/70 bg-surface/30"
                                }`}
                            >
                                <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center text-2xl mb-5">
                                    ↑
                                </div>

                                <h4 className="text-base font-semibold text-ink">
                                    Drag and drop your CSV file
                                </h4>

                                <p className="text-sm text-ink-secondary mt-1.5">
                                    or browse files from your computer
                                </p>

                                <label className="inline-block mt-6 px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-charcoal font-bold text-sm rounded-xl cursor-pointer transition">
                                    Browse CSV File

                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept=".csv,text/csv"
                                        className="hidden"
                                        disabled={loading}
                                        onChange={(event) =>
                                            handleFile(event.target.files[0])
                                        }
                                    />
                                </label>

                                <p className="text-xs text-ink-muted mt-4">
                                    Supported format: .csv · Max file size: 50 MB
                                </p>
                            </div>

                            {/* Selected File */}
                            {file && (
                                <div className="mt-6 p-4 bg-surface border border-line rounded-xl">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-10 h-10 shrink-0 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 flex items-center justify-center font-bold text-sm">
                                                CSV
                                            </div>

                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-ink truncate">
                                                    {file.name}
                                                </p>

                                                <p className="text-xs text-ink-secondary mt-0.5">
                                                    {formatFileSize(file.size)}
                                                    {headers.length > 0 && ` · ${headers.length} columns detected`}
                                                </p>
                                            </div>
                                        </div>

                                        <button
                                            onClick={removeFile}
                                            disabled={loading}
                                            className="text-xs font-semibold text-red-400 hover:text-red-300 disabled:opacity-40 px-2.5 py-1.5 rounded-lg hover:bg-red-500/10 transition"
                                        >
                                            Remove
                                        </button>
                                    </div>

                                    {headers.length > 0 && !loading && (
                                        <div className="mt-3 flex items-center gap-2 text-xs text-amber-300 font-medium">
                                            <span>✓</span>
                                            <span>
                                                Ready to import
                                                {isLargeFile ? " (fast preview loaded from start of file)" : ""}
                                            </span>
                                        </div>
                                    )}

                                    {/* Upload Progress Bar */}
                                    {loading && (
                                        <div className="mt-4">
                                            <div className="flex justify-between text-xs text-ink-secondary mb-1.5">
                                                <span>
                                                    {uploadProgress < 100
                                                        ? `Uploading file... ${uploadProgress}%`
                                                        : "Saving records to database... please wait"}
                                                </span>
                                                <span className="text-amber-400 font-semibold">
                                                    {uploadProgress}%
                                                </span>
                                            </div>
                                            <div className="w-full h-2 bg-charcoal rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-amber-500 transition-all duration-300"
                                                    style={{ width: `${uploadProgress}%` }}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Error */}
                            {error && (
                                <div className="mt-5 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
                                    {error}
                                </div>
                            )}

                            {/* CSV Preview */}
                            {headers.length > 0 && (
                                <div className="mt-8">
                                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                                        <div>
                                            <h3 className="text-base font-bold text-ink">
                                                Data Preview
                                            </h3>
                                            <p className="text-xs text-ink-secondary mt-1">
                                                First {previewRows.length} rows of your selected CSV
                                            </p>
                                        </div>

                                        <div className="flex gap-2.5">
                                            <div className="bg-surface border border-line rounded-xl px-3.5 py-2 text-center">
                                                <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                                                    Columns
                                                </p>
                                                <p className="text-sm font-bold text-amber-400">
                                                    {headers.length}
                                                </p>
                                            </div>

                                            <div className="bg-surface border border-line rounded-xl px-3.5 py-2 text-center">
                                                <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                                                    Size
                                                </p>
                                                <p className="text-sm font-bold text-ink">
                                                    {formatFileSize(file?.size)}
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="overflow-x-auto border border-line rounded-xl bg-asphalt">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-surface text-amber-400 uppercase tracking-wider">
                                                <tr>
                                                    {headers.map((header, index) => (
                                                        <th
                                                            key={index}
                                                            className="px-4 py-3 font-semibold whitespace-nowrap border-b border-line"
                                                        >
                                                            {header}
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>

                                            <tbody>
                                                {previewRows.map((row, rowIndex) => (
                                                    <tr
                                                        key={rowIndex}
                                                        className="border-t border-line hover:bg-surface/40 transition"
                                                    >
                                                        {headers.map((header, columnIndex) => (
                                                            <td
                                                                key={columnIndex}
                                                                className="px-4 py-3 text-ink-secondary whitespace-nowrap"
                                                            >
                                                                {row[columnIndex] || "—"}
                                                            </td>
                                                        ))}
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* Buttons */}
                            <div className="mt-8 flex flex-col sm:flex-row justify-end gap-3">
                                <button
                                    onClick={() => navigate("/dashboard")}
                                    disabled={loading}
                                    className="px-6 py-3 border border-line-strong rounded-xl text-sm font-semibold text-ink-secondary hover:text-ink hover:bg-surface transition disabled:opacity-40"
                                >
                                    Cancel
                                </button>

                                <button
                                    onClick={handleImport}
                                    disabled={!file || headers.length === 0 || loading}
                                    className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-charcoal font-bold text-sm rounded-xl disabled:opacity-40 disabled:cursor-not-allowed transition"
                                >
                                    {loading ? "Importing Dataset..." : "Import Data →"}
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Information Section */}
                    <div className="space-y-5">
                        <div className="bg-card border border-line rounded-2xl p-6">
                            <h3 className="font-bold text-base text-ink">
                                Upload Guidelines
                            </h3>

                            <div className="mt-5 space-y-4">
                                <div className="flex gap-3">
                                    <span className="h-7 w-7 shrink-0 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center text-xs font-bold">
                                        01
                                    </span>
                                    <div>
                                        <p className="text-sm font-semibold text-ink">CSV Format</p>
                                        <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                                            Upload standard comma-separated CSV files (up to 50 MB).
                                        </p>
                                    </div>
                                </div>

                                <div className="flex gap-3">
                                    <span className="h-7 w-7 shrink-0 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center text-xs font-bold">
                                        02
                                    </span>
                                    <div>
                                        <p className="text-sm font-semibold text-ink">Unique Column Headers</p>
                                        <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                                            Avoid blank or duplicate column names in your first row.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex gap-3">
                                    <span className="h-7 w-7 shrink-0 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center text-xs font-bold">
                                        03
                                    </span>
                                    <div>
                                        <p className="text-sm font-semibold text-ink">Multi-File Analytics</p>
                                        <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                                            Upload Orders and Order Items separately — they stay isolated and link automatically by order_id.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="bg-card border border-amber-500/25 rounded-2xl p-6">
                            <h3 className="font-bold text-sm text-amber-400 uppercase tracking-wider">
                                Smart Revenue Detection
                            </h3>

                            <p className="text-xs text-ink-secondary mt-3 leading-relaxed">
                                ProductPulse AI selects one primary revenue source (sales amount or order item price) to avoid double counting payments and item prices together.
                            </p>
                        </div>

                        <div className="bg-card border border-line rounded-2xl p-6">
                            <h3 className="font-bold text-sm text-ink">
                                Data Ownership & Privacy
                            </h3>

                            <p className="text-xs text-ink-secondary mt-2.5 leading-relaxed">
                                Every uploaded dataset is linked to your account in MongoDB. Other users cannot view or access your imported records.
                            </p>
                        </div>
                    </div>
                </div>

                {/* Uploaded Files Table */}
                <div className="mt-10 bg-card border border-line rounded-2xl p-6">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                        <div>
                            <h3 className="text-lg font-bold text-ink">
                                Uploaded Files
                            </h3>
                            <p className="text-xs text-ink-secondary mt-1">
                                History of datasets imported into your workspace.
                            </p>
                        </div>

                        <button
                            onClick={getImports}
                            disabled={fetching}
                            className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-surface hover:bg-surface-hover border border-line text-xs font-semibold text-amber-400 transition disabled:opacity-50"
                        >
                            {fetching ? "Refreshing..." : "↻ Refresh"}
                        </button>
                    </div>

                    {fetchError ? (
                        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-300 flex items-center justify-between gap-3">
                            <span>{fetchError}</span>
                            <button
                                onClick={getImports}
                                className="text-xs font-bold underline shrink-0"
                            >
                                Retry
                            </button>
                        </div>
                    ) : fetching ? (
                        <div className="py-10 text-center text-sm text-ink-secondary">
                            Loading uploaded files...
                        </div>
                    ) : imports.length === 0 ? (
                        <div className="py-12 border border-dashed border-line-strong rounded-xl text-center bg-surface/30">
                            <p className="text-sm font-semibold text-ink">
                                No files uploaded yet
                            </p>
                            <p className="text-xs text-ink-muted mt-1.5">
                                Upload your first CSV file above to start analyzing your business.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto border border-line rounded-xl">
                            <table className="w-full text-sm text-left">
                                <thead className="bg-surface text-amber-400 text-xs uppercase tracking-wider">
                                    <tr>
                                        <th className="px-4 py-3 font-semibold">File Name</th>
                                        <th className="px-4 py-3 font-semibold">Type</th>
                                        <th className="px-4 py-3 font-semibold">Size</th>
                                        <th className="px-4 py-3 font-semibold">Records Stored</th>
                                        <th className="px-4 py-3 font-semibold">Columns</th>
                                        <th className="px-4 py-3 font-semibold">Status</th>
                                        <th className="px-4 py-3 font-semibold">Upload Date</th>
                                        <th className="px-4 py-3 font-semibold text-right">Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {imports.map((item) => {
                                        const stored = Number(item.storedRecords ?? item.totalRecords) || 0;
                                        const expected = Number(item.totalRecords) || 0;
                                        const isComplete = item.isComplete !== false && stored >= expected;

                                        return (
                                            <tr
                                                key={item._id}
                                                className="border-t border-line hover:bg-surface/40 transition"
                                            >
                                                <td className="px-4 py-4 font-medium text-ink whitespace-nowrap">
                                                    {item.fileName}
                                                </td>

                                                <td className="px-4 py-4 whitespace-nowrap">
                                                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-surface border border-line text-ink-secondary">
                                                        {formatDatasetType(item.detectedType)}
                                                    </span>
                                                    {item.detectedCurrency && (
                                                        <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-300">
                                                            {item.detectedCurrency}
                                                        </span>
                                                    )}
                                                </td>

                                                <td className="px-4 py-4 text-ink-secondary whitespace-nowrap">
                                                    {formatFileSize(item.fileSize)}
                                                </td>

                                                <td className="px-4 py-4 text-ink whitespace-nowrap">
                                                    {formatCount(stored, item.detectedCurrency)}
                                                    {!isComplete && (
                                                        <span className="text-xs text-amber-400 ml-1.5">
                                                            / {formatCount(expected, item.detectedCurrency)}
                                                        </span>
                                                    )}
                                                </td>

                                                <td className="px-4 py-4 text-ink-secondary whitespace-nowrap">
                                                    {item.headers?.length || 0}
                                                </td>

                                                <td className="px-4 py-4 whitespace-nowrap">
                                                    <span
                                                        className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                                                            isComplete
                                                                ? "bg-surface border-line-strong text-ink-secondary"
                                                                : "bg-amber-500/10 border-amber-500/25 text-amber-300"
                                                        }`}
                                                    >
                                                        {isComplete ? "Complete" : "Partial"}
                                                    </span>
                                                </td>

                                                <td className="px-4 py-4 text-ink-muted whitespace-nowrap">
                                                    {new Date(item.createdAt).toLocaleDateString()}
                                                </td>

                                                <td className="px-4 py-4 whitespace-nowrap text-right">
                                                    <button
                                                        onClick={() => handleDeleteImport(item)}
                                                        disabled={deletingId === item._id}
                                                        className="text-xs font-semibold text-red-400 hover:text-red-300 hover:bg-red-500/10 px-2.5 py-1.5 rounded-lg transition disabled:opacity-40"
                                                    >
                                                        {deletingId === item._id ? "Deleting..." : "Delete"}
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
};

export default UploadData;
