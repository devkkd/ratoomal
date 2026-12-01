"use client";

import { useState, useRef, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import {
  UploadCloud,
  FolderUp,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Video,
  Image as ImageIcon,
  RefreshCw,
  Download,
  Trash2,
  ArrowRight,
  Layers,
  Sparkles,
  Search,
  Check,
  X,
  Plus,
  FileText,
  HelpCircle,
  ExternalLink
} from 'lucide-react';

// Normalize product code (case-insensitive, ignores spaces, hyphens, underscores)
function normalizeCode(c) {
  return (c || '').toString().trim().toUpperCase().replace(/[\s_-]+/g, '');
}

// Extract product code from filename or folder path without truncating code numbers (e.g. "IMAGE 21", "ALM-80")
function extractProductCodeFromPath(fileName, relativePath) {
  // 1. If from a folder (e.g. "IMAGE 21/front.jpg" or "RT-101/image1.jpg")
  if (relativePath && relativePath.includes('/')) {
    const parts = relativePath.split('/').filter(Boolean);
    if (parts.length > 1) {
      const parentFolder = parts[parts.length - 2].trim();
      if (!['images', 'videos', 'media', 'products', 'upload', 'assets'].includes(parentFolder.toLowerCase())) {
        return parentFolder.toUpperCase();
      }
    }
  }

  // 2. From filename
  const dotIndex = fileName.lastIndexOf('.');
  let baseName = (dotIndex !== -1 ? fileName.substring(0, dotIndex) : fileName).trim();

  // Strip thumbnail/main/video suffixes:
  baseName = baseName.replace(/[_\s-]+(thumb|thumbnail|main|front|video|vid|360)$/i, '');

  // Strip gallery indices like "_1", "-1", " (1)", "_gallery1", "-img2"
  // (Only when separated by underscore, hyphen, or parenthesis — NEVER strips space+numbers like "IMAGE 21")
  const galleryMatch = baseName.match(/^(.*?)(?:[_-](?:\d+|gallery\d*|img\d*|\w*image\d*)|(?:\s*\(\d+\)))$/i);
  if (galleryMatch && galleryMatch[1] && galleryMatch[1].trim()) {
    baseName = galleryMatch[1].trim();
  }

  return baseName.toUpperCase();
}

function analyzeMediaFile(file) {
  const relativePath = file.webkitRelativePath || '';
  const fileName = file.name;
  const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(fileName);
  const isImage = file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|avif|gif)$/i.test(fileName);

  const dotIndex = fileName.lastIndexOf('.');
  const baseName = (dotIndex !== -1 ? fileName.substring(0, dotIndex) : fileName).trim();

  const isThumbnail = /[-_](thumb|thumbnail|main|front)$/i.test(baseName) || !/[-_\s]\d+$/i.test(baseName);
  const detectedCode = extractProductCodeFromPath(fileName, relativePath);

  return {
    id: `${fileName}_${file.size}_${Date.now()}_${Math.random()}`,
    file,
    fileName,
    relativePath,
    size: file.size,
    type: file.type,
    isVideo,
    isImage,
    detectedCode,
    isThumbnail: isThumbnail && !isVideo,
    status: 'pending', // 'pending' | 'uploading' | 'completed' | 'failed'
    url: '',
    error: null,
  };
}

export default function SmartBulkUploadPage() {
  const [step, setStep] = useState(1); // 1: Media, 2: Excel, 3: Review

  // Media files state
  const [mediaList, setMediaList] = useState([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaProgress, setMediaProgress] = useState({ current: 0, total: 0, percent: 0 });

  // Map of uploaded & indexed media: { [normalizedCode]: { code, thumbnail, images: [], video360 } }
  const [mediaMap, setMediaMap] = useState({});

  // Excel state
  const [excelFile, setExcelFile] = useState(null);
  const [parsedRows, setParsedRows] = useState([]);
  const [parsingExcel, setParsingExcel] = useState(false);
  const [updateExisting, setUpdateExisting] = useState(true);

  // Search & filter in review table
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'with_media' | 'no_media'

  // Final Import state
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  // Export state
  const [exportLoading, setExportLoading] = useState(false);

  // File input refs
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const excelInputRef = useRef(null);
  const singleImageInputRef = useRef(null);
  const [targetRowForSingleImage, setTargetRowForSingleImage] = useState(null);

  // -------------------------------------------------------------
  // 1. FILE & FOLDER SELECTION (AUTO-UPLOADS TO R2)
  // -------------------------------------------------------------
  const handleFilesChosen = (e) => {
    const rawFiles = Array.from(e.target.files || []);
    if (rawFiles.length === 0) return;

    const analyzed = rawFiles
      .filter(f => f.type.startsWith('image/') || f.type.startsWith('video/') || /\.(jpg|jpeg|png|webp|avif|mp4|webm|mov)$/i.test(f.name))
      .map(analyzeMediaFile);

    setMediaList(prev => [...prev, ...analyzed]);
    e.target.value = '';

    // Automatically trigger upload so user doesn't miss it!
    setTimeout(() => {
      startUploadQueue(analyzed);
    }, 100);
  };

  // Upload a given list of media files directly to R2 via server endpoint
  const startUploadQueue = async (itemsToUpload) => {
    if (!itemsToUpload || itemsToUpload.length === 0) return;

    setUploadingMedia(true);
    const total = itemsToUpload.length;
    setMediaProgress({ current: 0, total, percent: 0 });

    const concurrency = 4;
    let completed = 0;
    const updatedMediaMap = { ...mediaMap };

    for (let i = 0; i < itemsToUpload.length; i += concurrency) {
      const batch = itemsToUpload.slice(i, i + concurrency);

      await Promise.all(
        batch.map(async (item) => {
          setMediaList(prev => prev.map(m => m.id === item.id ? { ...m, status: 'uploading' } : m));

          try {
            const fd = new FormData();
            fd.append('file', item.file);
            fd.append('folder', item.isVideo ? 'products/videos' : 'products');

            const res = await fetch('/api/admin/upload', {
              method: 'POST',
              body: fd,
            });

            const data = await res.json();
            if (!data.success) {
              throw new Error(data.error || 'Server upload failed');
            }

            const publicUrl = data.url;

            // Mark as completed
            setMediaList(prev => prev.map(m => m.id === item.id ? { ...m, status: 'completed', url: publicUrl } : m));

            // Index into mediaMap by normalized code
            const norm = normalizeCode(item.detectedCode);
            if (norm) {
              if (!updatedMediaMap[norm]) {
                updatedMediaMap[norm] = {
                  code: item.detectedCode,
                  thumbnail: '',
                  images: [],
                  video360: '',
                };
              }

              if (item.isVideo) {
                updatedMediaMap[norm].video360 = publicUrl;
              } else {
                if (!updatedMediaMap[norm].images.includes(publicUrl)) {
                  updatedMediaMap[norm].images.push(publicUrl);
                }
                if (item.isThumbnail || !updatedMediaMap[norm].thumbnail) {
                  updatedMediaMap[norm].thumbnail = publicUrl;
                }
              }
            }

          } catch (err) {
            console.error(`Upload failed for ${item.fileName}:`, err);
            setMediaList(prev => prev.map(m => m.id === item.id ? { ...m, status: 'failed', error: err.message } : m));
          } finally {
            completed++;
            setMediaProgress({
              current: completed,
              total,
              percent: Math.round((completed / total) * 100),
            });
          }
        })
      );
    }

    setMediaMap(updatedMediaMap);
    setUploadingMedia(false);
  };

  const removeMediaItem = (id) => {
    setMediaList(prev => prev.filter(item => item.id !== id));
  };

  const clearAllMedia = () => {
    if (uploadingMedia) return;
    if (confirm('Clear all media?')) {
      setMediaList([]);
      setMediaMap({});
    }
  };

  // -------------------------------------------------------------
  // SINGLE ROW DIRECT IMAGE ATTACHMENT (FROM STEP 3)
  // -------------------------------------------------------------
  const handleAttachImageToRow = (code) => {
    setTargetRowForSingleImage(code);
    singleImageInputRef.current?.click();
  };

  const onSingleImageSelected = async (e) => {
    const file = e.target.files?.[0];
    const targetCode = targetRowForSingleImage;
    if (!file || !targetCode) return;

    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'products');

      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        body: fd,
      });

      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Upload failed');

      const publicUrl = data.url;
      const norm = normalizeCode(targetCode);

      setMediaMap(prev => {
        const existing = prev[norm] || { code: targetCode, thumbnail: '', images: [], video360: '' };
        return {
          ...prev,
          [norm]: {
            ...existing,
            thumbnail: existing.thumbnail || publicUrl,
            images: [...new Set([...existing.images, publicUrl])],
          },
        };
      });

      alert(`✅ Image attached to ${targetCode} successfully!`);
    } catch (err) {
      alert(`Upload failed: ${err.message}`);
    } finally {
      e.target.value = '';
      setTargetRowForSingleImage(null);
    }
  };

  // -------------------------------------------------------------
  // 2. EXCEL TEMPLATE DOWNLOAD
  // -------------------------------------------------------------
  const downloadCleanTemplate = () => {
    const sampleData = [
      {
        'Product Code*': 'IMAGE 21',
        'Product Name*': 'New Test Wooden Statue',
        'Category*': 'God Figure',
        'Sub Category': 'Ram Darbar',
        'Price*': 999,
        'MOQ': 1,
        'Sizes (comma separated)': '6", 8", 10", 12"',
        'Material': 'Kadamb Wood',
        'Color': 'Natural Polish',
        'Availability': 'In Stock',
        'Features (comma separated)': 'Handcrafted, Termite Resistant',
        'Short Description': 'Exquisite sitting handcrafted statue.',
        'Description': 'Traditional Jaipuri hand-carved statue made with authentic wooden craftsmanship.',
      },
      {
        'Product Code*': 'IMAGE 44',
        'Product Name*': 'Royal Handcrafted Wooden Figurine',
        'Category*': 'God Figure',
        'Sub Category': 'Ram Darbar',
        'Price*': 999,
        'MOQ': 2,
        'Sizes (comma separated)': '4", 6", 8"',
        'Material': 'Teak Wood',
        'Color': 'Antique Polish',
        'Availability': 'In Stock',
        'Features (comma separated)': 'Intricate Carving, Premium Finish',
        'Short Description': 'Handmade royal wooden figurine.',
        'Description': 'Handmade royal figurine representing the rich heritage of Rajasthan decor.',
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleData);
    worksheet['!cols'] = [
      { wch: 16 }, // Code
      { wch: 35 }, // Name
      { wch: 18 }, // Category
      { wch: 18 }, // Sub Category
      { wch: 12 }, // Price
      { wch: 8 },  // MOQ
      { wch: 25 }, // Sizes
      { wch: 18 }, // Material
      { wch: 18 }, // Color
      { wch: 14 }, // Availability
      { wch: 35 }, // Features
      { wch: 40 }, // Short Description
      { wch: 50 }, // Description
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Product Template');
    XLSX.writeFile(workbook, 'Ratoomals_Bulk_Product_Template.xlsx');
  };

  // -------------------------------------------------------------
  // 3. EXCEL FILE HANDLING & INSTANT MATCHING
  // -------------------------------------------------------------
  const handleExcelSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setExcelFile(file);
    setParsingExcel(true);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

      if (rows.length === 0) {
        alert('The uploaded Excel file has no rows.');
        setParsedRows([]);
        return;
      }

      setParsedRows(rows);
      setStep(3); // Move to review step immediately
    } catch (err) {
      console.error('Error reading Excel:', err);
      alert(`Failed to read Excel file: ${err.message}`);
    } finally {
      setParsingExcel(false);
      e.target.value = '';
    }
  };

  // Match rows with media library using normalized codes
  const matchedProducts = useMemo(() => {
    return parsedRows.map((row, idx) => {
      const code = (row['Product Code*'] || row['Product Code'] || row.code || '').toString().trim();
      const name = (row['Product Name*'] || row['Product Name'] || row.name || code).toString().trim();
      const category = (row['Category*'] || row['Category'] || row.category || 'General').toString().trim();
      const subCategory = (row['Sub Category'] || row['SubCategory'] || row.subCategory || '').toString().trim();
      const price = row['Price*'] || row['Price'] || row.price || 0;
      const moq = row['MOQ'] || row.moq || 1;
      const sizes = row['Sizes (comma separated)'] || row['Sizes'] || row.sizes || '';

      const norm = normalizeCode(code);
      const matched = mediaMap[norm];

      // Ignore dummy placeholder URLs from old template
      const isPlaceholder = (u) => !u || u.includes('your-cloud');

      const thumbnail = matched?.thumbnail || (!isPlaceholder(row['Thumbnail URL']) ? row['Thumbnail URL'] : '');
      const images = matched?.images?.length > 0 ? matched.images : (!isPlaceholder(row['Image URLs']) ? [row['Image URLs']] : []);
      const video360 = matched?.video360 || (!isPlaceholder(row['Video URL']) ? row['Video URL'] : '');

      const hasMedia = Boolean(thumbnail || images.length > 0 || video360);

      return {
        rowIndex: idx + 2,
        code,
        name,
        category,
        subCategory,
        price,
        moq,
        sizes,
        thumbnail,
        images,
        video360,
        hasMedia,
        mediaCount: images.length,
        hasVideo: Boolean(video360),
        rawRow: row,
      };
    });
  }, [parsedRows, mediaMap]);

  // Filtered rows for review table
  const displayedRows = useMemo(() => {
    return matchedProducts.filter(item => {
      const matchesSearch =
        item.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.category.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;
      if (statusFilter === 'with_media') return item.hasMedia;
      if (statusFilter === 'no_media') return !item.hasMedia;
      return true;
    });
  }, [matchedProducts, searchQuery, statusFilter]);

  // -------------------------------------------------------------
  // 4. IMPORT PRODUCTS TO DATABASE (SENDS DIRECT MATCHED DATA)
  // -------------------------------------------------------------
  const handleFinalImport = async () => {
    if (matchedProducts.length === 0) {
      alert('No products to import.');
      return;
    }

    if (!confirm(`Are you ready to import ${matchedProducts.length} products to the website database?`)) {
      return;
    }

    setImporting(true);
    setImportResult(null);

    try {
      // Build clean payload with exact matched media
      const payloadProducts = matchedProducts.map(p => ({
        ...p.rawRow,
        code: p.code,
        name: p.name,
        category: p.category,
        subCategory: p.subCategory,
        price: p.price,
        moq: p.moq,
        sizes: p.sizes,
        thumbnail: p.thumbnail,
        images: p.images,
        video360: p.video360,
      }));

      const response = await fetch('/api/admin/products/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          products: payloadProducts,
          mediaMap,
          updateExisting,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || `Server returned error status ${response.status}`);
      }

      setImportResult(data);

      if (data.success) {
        alert(`🎉 Success! ${data.created} created, ${data.updated} updated.`);
      } else {
        alert(`⚠️ Completed with issues: ${data.message}`);
      }

    } catch (err) {
      console.error('Final import error:', err);
      alert(`❌ Import failed: ${err.message}`);
    } finally {
      setImporting(false);
    }
  };

  // -------------------------------------------------------------
  // 5. EXPORT PRODUCTS
  // -------------------------------------------------------------
  const handleExportExistingProducts = async () => {
    setExportLoading(true);
    try {
      const res = await fetch('/api/admin/products/export');
      const data = await res.json();

      if (data.success && data.products) {
        const rows = data.products.map((p, idx) => ({
          'S.No': idx + 1,
          'Product Code*': p.code || '',
          'Product Name*': p.name || '',
          'Category*': p.category?.name || '',
          'Sub Category': p.subCategory?.name || '',
          'Price*': p.price || 0,
          'MOQ': p.moq || 1,
          'Sizes (comma separated)': Array.isArray(p.sizes) ? p.sizes.join(', ') : '',
          'Thumbnail URL': p.thumbnail || '',
          'Image URLs': Array.isArray(p.images) ? p.images.join(', ') : '',
          'Video URL': p.video360 || '',
          'Availability': p.availability || 'In Stock',
          'Material': p.material || '',
          'Color': p.color || '',
          'Description': p.description || '',
        }));

        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Products');
        XLSX.writeFile(wb, `Ratoomals_Products_Catalogue_${Date.now()}.xlsx`);
        alert(`✅ Exported ${rows.length} products successfully!`);
      } else {
        throw new Error(data.message || 'Export returned no products');
      }
    } catch (err) {
      console.error('Export error:', err);
      alert(`Export failed: ${err.message}`);
    } finally {
      setExportLoading(false);
    }
  };

  const mediaCodesCount = Object.keys(mediaMap).length;
  const matchedWithMediaCount = matchedProducts.filter(p => p.hasMedia).length;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      {/* Hidden single-image input for direct row attachment */}
      <input
        ref={singleImageInputRef}
        type="file"
        accept="image/*"
        onChange={onSingleImageSelected}
        className="hidden"
      />

      {/* Header */}
      <div className="max-w-7xl mx-auto mb-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                Auto Matching
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                Cloudflare R2 Direct
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
              Smart Bulk Product Upload
            </h1>
            <p className="text-slate-600 text-sm mt-1">
              Upload images/videos in bulk &rarr; Upload Excel &rarr; Code automatically links media with products!
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={downloadCleanTemplate}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium text-sm transition-all shadow-sm"
            >
              <Download className="w-4 h-4 text-slate-500" />
              Download Excel Template
            </button>

            <button
              onClick={handleExportExistingProducts}
              disabled={exportLoading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium text-sm transition-all shadow-sm disabled:opacity-50"
            >
              {exportLoading ? <RefreshCw className="w-4 h-4 animate-spin text-amber-600" /> : <FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
              Export Catalogue
            </button>
          </div>
        </div>

        {/* Step Progression Bar */}
        <div className="mt-8 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Step 1 */}
            <button
              onClick={() => setStep(1)}
              className={`flex items-start gap-3 p-3 rounded-xl transition-all text-left ${
                step === 1 ? 'bg-amber-50 border border-amber-200' : 'hover:bg-slate-50'
              }`}
            >
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                mediaCodesCount > 0
                  ? 'bg-emerald-500 text-white'
                  : step === 1
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}>
                {mediaCodesCount > 0 ? <Check className="w-4 h-4" /> : '1'}
              </div>
              <div>
                <p className="font-semibold text-sm text-slate-900">Step 1: Upload Media</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {mediaCodesCount > 0 ? `${mediaCodesCount} codes ready in storage` : 'Images, videos or entire folder'}
                </p>
              </div>
            </button>

            {/* Step 2 */}
            <button
              onClick={() => setStep(2)}
              className={`flex items-start gap-3 p-3 rounded-xl transition-all text-left ${
                step === 2 ? 'bg-amber-50 border border-amber-200' : 'hover:bg-slate-50'
              }`}
            >
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                parsedRows.length > 0
                  ? 'bg-emerald-500 text-white'
                  : step === 2
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}>
                {parsedRows.length > 0 ? <Check className="w-4 h-4" /> : '2'}
              </div>
              <div>
                <p className="font-semibold text-sm text-slate-900">Step 2: Upload Excel</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {parsedRows.length > 0 ? `${parsedRows.length} products loaded` : 'No Image URLs required!'}
                </p>
              </div>
            </button>

            {/* Step 3 */}
            <button
              onClick={() => setStep(3)}
              className={`flex items-start gap-3 p-3 rounded-xl transition-all text-left ${
                step === 3 ? 'bg-amber-50 border border-amber-200' : 'hover:bg-slate-50'
              }`}
            >
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                step === 3 ? 'bg-amber-600 text-white' : 'bg-slate-200 text-slate-600'
              }`}>
                3
              </div>
              <div>
                <p className="font-semibold text-sm text-slate-900">Step 3: Review & Publish</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Preview matched media & 1-click import
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto">
        {/* ========================================================= */}
        {/* STEP 1: MEDIA UPLOAD (IMAGES & VIDEOS)                    */}
        {/* ========================================================= */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-6 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-amber-500" />
                    Upload Product Images & Videos
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Name your files after your Product Code (e.g. <code className="bg-slate-100 px-1.5 py-0.5 rounded text-amber-700">IMAGE 21.jpg</code>, <code className="bg-slate-100 px-1.5 py-0.5 rounded text-amber-700">IMAGE 21_1.jpg</code>, <code className="bg-slate-100 px-1.5 py-0.5 rounded text-amber-700">IMAGE 21.mp4</code>) or select a folder named after the code!
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*"
                    onChange={handleFilesChosen}
                    className="hidden"
                  />
                  <input
                    ref={folderInputRef}
                    type="file"
                    // @ts-ignore
                    webkitdirectory=""
                    directory=""
                    multiple
                    onChange={handleFilesChosen}
                    className="hidden"
                  />

                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingMedia}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-medium text-sm transition-all shadow-sm disabled:opacity-50"
                  >
                    <UploadCloud className="w-4 h-4" />
                    Select Multiple Files
                  </button>

                  <button
                    onClick={() => folderInputRef.current?.click()}
                    disabled={uploadingMedia}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm transition-all shadow-sm disabled:opacity-50"
                  >
                    <FolderUp className="w-4 h-4" />
                    Upload Entire Folder
                  </button>
                </div>
              </div>

              {/* Upload Drag & Drop Zone */}
              {mediaList.length === 0 ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-300 hover:border-amber-500 hover:bg-amber-50/30 rounded-2xl p-12 text-center cursor-pointer transition-all"
                >
                  <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <UploadCloud className="w-8 h-8" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-800">
                    Click here to select images and videos, or drag & drop files
                  </h3>
                  <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                    Files upload automatically to Cloudflare R2 and map to their Product Codes instantly!
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Summary bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <div className="flex items-center gap-4 text-sm text-slate-700">
                      <span><strong>{mediaList.length}</strong> files</span>
                      <span>&bull;</span>
                      <span><strong>{mediaCodesCount}</strong> product codes indexed</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={clearAllMedia}
                        disabled={uploadingMedia}
                        className="px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                      >
                        Clear All
                      </button>

                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingMedia}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-all"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add More
                      </button>
                    </div>
                  </div>

                  {/* Progress bar */}
                  {uploadingMedia && (
                    <div className="space-y-1.5 bg-amber-50 p-3 rounded-xl border border-amber-200">
                      <div className="flex justify-between text-xs font-medium text-amber-900">
                        <span className="flex items-center gap-1.5">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-600" />
                          Uploading media to Cloudflare R2...
                        </span>
                        <span>{mediaProgress.current} / {mediaProgress.total} files ({mediaProgress.percent}%)</span>
                      </div>
                      <div className="w-full bg-amber-200/50 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-amber-600 h-2 rounded-full transition-all duration-300"
                          style={{ width: `${mediaProgress.percent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Selected files preview list */}
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
                    {mediaList.map((item) => (
                      <div key={item.id} className="flex items-center justify-between p-3 hover:bg-slate-50 transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            item.isVideo ? 'bg-purple-100 text-purple-600' : 'bg-blue-100 text-blue-600'
                          }`}>
                            {item.isVideo ? <Video className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                          </div>

                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {item.fileName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {(item.size / 1024 / 1024).toFixed(2)} MB &bull; Detected Code:{' '}
                              <span className="font-semibold text-amber-700 bg-amber-50 px-1 py-0.5 rounded">
                                {item.detectedCode || 'None'}
                              </span>
                              {item.isThumbnail && (
                                <span className="ml-1.5 font-semibold text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded">
                                  Thumbnail
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          {item.status === 'completed' && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                              <CheckCircle2 className="w-4 h-4" /> Uploaded to R2
                            </span>
                          )}
                          {item.status === 'uploading' && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Uploading...
                            </span>
                          )}
                          {item.status === 'failed' && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600">
                              <AlertTriangle className="w-4 h-4" /> Failed
                            </span>
                          )}
                          {item.status === 'pending' && (
                            <span className="text-xs text-slate-400">Queued</span>
                          )}

                          {!uploadingMedia && (
                            <button
                              onClick={() => removeMediaItem(item.id)}
                              className="text-slate-400 hover:text-rose-600 p-1"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Next step prompt */}
            <div className="flex justify-end">
              <button
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm transition-all shadow-md"
              >
                Continue to Step 2: Upload Excel
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* STEP 2: EXCEL UPLOAD                                      */}
        {/* ========================================================= */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-6 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                    Upload Excel / CSV Sheet
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Upload your product spreadsheet. You <strong className="text-slate-800">do not need</strong> to enter any image or video URLs in Excel!
                  </p>
                </div>

                <button
                  onClick={downloadCleanTemplate}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-medium transition-all"
                >
                  <Download className="w-4 h-4" />
                  Download Sample Template
                </button>
              </div>

              {/* Excel Dropzone */}
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelSelected}
                className="hidden"
              />

              <div
                onClick={() => excelInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/20 rounded-2xl p-12 text-center cursor-pointer transition-all"
              >
                <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  {parsingExcel ? (
                    <RefreshCw className="w-8 h-8 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-8 h-8" />
                  )}
                </div>
                <h3 className="text-base font-semibold text-slate-800">
                  {excelFile ? `Selected: ${excelFile.name}` : 'Click here to select your Excel file (.xlsx, .xls, .csv)'}
                </h3>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  {parsingExcel ? 'Reading spreadsheet data...' : 'Rows will be parsed instantly and matched with your uploaded media.'}
                </p>
              </div>

              {/* Options */}
              <div className="mt-6 pt-6 border-t border-slate-100 flex items-center gap-3">
                <input
                  type="checkbox"
                  id="updateExistingCheckbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                  className="w-4 h-4 text-amber-600 rounded border-slate-300 focus:ring-amber-500"
                />
                <label htmlFor="updateExistingCheckbox" className="text-sm font-medium text-slate-700 cursor-pointer">
                  Update existing products if Product Code already exists in database (Recommended)
                </label>
              </div>
            </div>

            {/* Back & Next Navigation */}
            <div className="flex items-center justify-between">
              <button
                onClick={() => setStep(1)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                &larr; Back to Media Upload
              </button>

              {parsedRows.length > 0 && (
                <button
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm transition-all shadow-md"
                >
                  Continue to Step 3: Review & Publish ({parsedRows.length} rows)
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* STEP 3: REVIEW & PUBLISH                                  */}
        {/* ========================================================= */}
        {step === 3 && (
          <div className="space-y-6">
            {/* Top Counters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase">Total in Excel</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{parsedRows.length}</p>
                <p className="text-xs text-slate-400 mt-0.5">Rows detected</p>
              </div>

              <div className="bg-white border border-emerald-100 rounded-2xl p-4 shadow-sm bg-gradient-to-br from-white to-emerald-50/30">
                <p className="text-xs font-semibold text-emerald-700 uppercase">Matched with Media</p>
                <p className="text-2xl font-bold text-emerald-700 mt-1">{matchedWithMediaCount}</p>
                <p className="text-xs text-emerald-600 mt-0.5">Photos/video auto-linked</p>
              </div>

              <div className="bg-white border border-amber-100 rounded-2xl p-4 shadow-sm bg-gradient-to-br from-white to-amber-50/30">
                <p className="text-xs font-semibold text-amber-700 uppercase">Missing Media</p>
                <p className="text-2xl font-bold text-amber-700 mt-1">{parsedRows.length - matchedWithMediaCount}</p>
                <p className="text-xs text-amber-600 mt-0.5">Can attach right here!</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase">Mode</p>
                <p className="text-sm font-bold text-slate-900 mt-1">
                  {updateExisting ? 'Upsert (Update & Create)' : 'Create New Only'}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">Safe update enabled</p>
              </div>
            </div>

            {/* Quick Upload Bar in Step 3 */}
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-600 shrink-0" />
                <span className="text-sm text-amber-900 font-medium">
                  Need to add more photos or videos? Upload them right here:
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingMedia}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-all shadow-sm flex items-center gap-1.5"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Upload Images/Videos
                </button>
                <button
                  onClick={() => folderInputRef.current?.click()}
                  disabled={uploadingMedia}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-all shadow-sm flex items-center gap-1.5"
                >
                  <FolderUp className="w-3.5 h-3.5" />
                  Upload Folder
                </button>
              </div>
            </div>

            {/* Filter & Action Bar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[240px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by code, name, category..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-medium">
                  <button
                    onClick={() => setStatusFilter('all')}
                    className={`px-3 py-1.5 rounded-lg transition-all ${
                      statusFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All ({matchedProducts.length})
                  </button>
                  <button
                    onClick={() => setStatusFilter('with_media')}
                    className={`px-3 py-1.5 rounded-lg transition-all ${
                      statusFilter === 'with_media' ? 'bg-white text-emerald-700 shadow-sm font-semibold' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    With Media ({matchedWithMediaCount})
                  </button>
                  <button
                    onClick={() => setStatusFilter('no_media')}
                    className={`px-3 py-1.5 rounded-lg transition-all ${
                      statusFilter === 'no_media' ? 'bg-white text-amber-700 shadow-sm font-semibold' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    No Media ({parsedRows.length - matchedWithMediaCount})
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => setStep(2)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Change Excel
                </button>

                <button
                  onClick={handleFinalImport}
                  disabled={importing || parsedRows.length === 0}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-all shadow-md disabled:opacity-50"
                >
                  {importing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Importing to Database...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Import & Publish Products
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Results Modal / Notification if completed */}
            {importResult && (
              <div className={`p-4 rounded-2xl border ${
                importResult.success ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'
              }`}>
                <div className="flex items-start gap-3">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    importResult.success ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                  }`}>
                    {importResult.success ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
                  </div>
                  <div className="flex-1 text-sm">
                    <p className="font-bold text-slate-900">{importResult.message}</p>
                    <p className="text-xs text-slate-600 mt-1">
                      Created: <strong>{importResult.created}</strong> &bull; Updated: <strong>{importResult.updated}</strong> &bull; Errors: <strong>{importResult.failed?.length || 0}</strong>
                    </p>
                    {importResult.failed?.length > 0 && (
                      <div className="mt-2 p-2 bg-white rounded-lg border border-rose-100 text-xs font-mono text-rose-700 max-h-32 overflow-y-auto">
                        {importResult.failed.map((err, i) => (
                          <div key={i}>{err}</div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Review Table */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Row</th>
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Product Name</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Price / MOQ</th>
                      <th className="py-3 px-4">Attached Media</th>
                      <th className="py-3 px-4">Thumbnail Preview</th>
                      <th className="py-3 px-4 text-right">Quick Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-400">
                          No matching products found.
                        </td>
                      </tr>
                    ) : (
                      displayedRows.map((item) => (
                        <tr key={item.rowIndex} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-4 text-xs font-mono text-slate-400">
                            #{item.rowIndex}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded text-xs">
                              {item.code}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-800 max-w-[200px] truncate">
                            {item.name}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {item.category}
                            {item.subCategory && <span className="text-slate-400"> / {item.subCategory}</span>}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            ₹{item.price} <span className="text-slate-400">(MOQ: {item.moq})</span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {item.hasMedia ? (
                                <>
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                                    <ImageIcon className="w-3 h-3" />
                                    {item.mediaCount} image{item.mediaCount !== 1 ? 's' : ''}
                                  </span>
                                  {item.hasVideo && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                                      <Video className="w-3 h-3" />
                                      Video
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                                  No media linked
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {item.thumbnail ? (
                              <img
                                src={item.thumbnail}
                                alt={item.code}
                                className="w-11 h-11 object-cover rounded-lg border border-slate-200"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 text-xs">
                                No img
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => handleAttachImageToRow(item.code)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-amber-100 hover:text-amber-900 text-slate-700 text-xs font-medium transition-all"
                            >
                              <Plus className="w-3 h-3" />
                              Attach Image
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
