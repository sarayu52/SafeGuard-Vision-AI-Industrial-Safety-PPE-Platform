import React, { useState, useRef, useEffect } from 'react';
import {
  UploadCloud,
  FileCheck2,
  AlertCircle,
  HardHat,
  Sliders,
  Play,
  Pause,
  Square,
  Camera,
  Video,
  VideoOff,
  Layers,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  X,
  FileVideo,
  FileImage,
  Download,
  FileSpreadsheet,
  BookOpen,
  FileText,
  ChevronRight,
  ShieldAlert,
  Trash2,
  Clock,
  Users,
  Eye,
  Film,
} from 'lucide-react';
import { api } from '../services/api';
import { MediaItem, VideoProcessingStatus } from '../types';
import { useToast } from '../context/ToastContext';
import liveDetectionPhoto from '../assets/images/workplace_live_detection_1795015114701.jpg';
import compliantWorkerPhoto from '../assets/images/workplace_compliant_worker_1795015098072.jpg';
import vestViolationPhoto from '../assets/images/workplace_vest_violation_1795015097271.jpg';

interface UploadMediaProps {
  mediaMode?: 'all' | 'image' | 'video';
  onAnalysisComplete: (analysisId: string) => void;
  onNavigateToInspectionReport?: (analysisId: string) => void;
  onNavigateToKnowledgeAssistant?: () => void;
  defaultSite?: string;
}

export const UploadMedia: React.FC<UploadMediaProps> = ({
  mediaMode = 'all',
  onAnalysisComplete,
  onNavigateToInspectionReport,
  onNavigateToKnowledgeAssistant,
  defaultSite,
}) => {
  const { showToast } = useToast();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [videoMetaInfo, setVideoMetaInfo] = useState<{ duration: number; width: number; height: number } | null>(null);
  const [videoHistory, setVideoHistory] = useState<MediaItem[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [liveVideoStatus, setLiveVideoStatus] = useState<VideoProcessingStatus | null>(null);
  const pollIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (pollIntervalRef.current) {
        window.clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  const loadVideoHistory = async () => {
    if (mediaMode !== 'video') return;
    setLoadingVideos(true);
    try {
      const list = await api.getVideos({
        site: defaultSite && defaultSite !== 'All' ? defaultSite : undefined,
      });
      setVideoHistory(list || []);
    } catch {
      // quiet
    } finally {
      setLoadingVideos(false);
    }
  };

  useEffect(() => {
    loadVideoHistory();
  }, [mediaMode, defaultSite]);

  // Form Configuration
  const [siteName, setSiteName] = useState(defaultSite === 'All' ? 'Apex Construction Site B' : (defaultSite || 'Apex Construction Site B'));
  const [industry, setIndustry] = useState('Construction Sites');
  const [locationCode, setLocationCode] = useState('ZONE-CRANE-04');
  const [department, setDepartment] = useState('Heavy Machinery Operations');
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.50);
  const [samplingRate, setSamplingRate] = useState(1.0);
  const [notes, setNotes] = useState('');
  
  // PPE Requirements
  const [requiredPPE, setRequiredPPE] = useState<Record<string, boolean>>({
    helmet: true,
    vest: true,
    gloves: true,
    safety_shoes: true,
    goggles: true,
    mask: false,
  });

  // Upload/Processing state
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedAnalysis, setCompletedAnalysis] = useState<{
    analysisId: string;
    mediaId: string;
    reportNumber?: string;
    result?: any;
  } | null>(null);

  const isSelectedVideo = (file: File | null) =>
    Boolean(file && (file.type.startsWith('video/') || /\.(mp4|avi|mov|mkv|webm)$/i.test(file.name)));

  const handleFileChange = (file: File) => {
    const validExtensions =
      mediaMode === 'image'
        ? /\.(jpe?g|png|webp|bmp|svg)$/i
        : mediaMode === 'video'
        ? /\.(mp4|avi|mov|mkv|webm)$/i
        : /\.(jpe?g|png|webp|bmp|svg|mp4|avi|mov|mkv|webm)$/i;
    if (!validExtensions.test(file.name)) {
      setErrorMessage(
        mediaMode === 'image'
          ? 'Unsupported image format. Please upload JPG, PNG, WEBP, BMP, or SVG.'
          : mediaMode === 'video'
          ? 'Unsupported video format. Please upload MP4, AVI, MOV, MKV, or WEBM.'
          : 'Unsupported file format. Please upload JPG, PNG, WEBP, BMP, SVG, MP4, AVI, MOV, or WEBM.'
      );
      return;
    }

    if (file.size > 200 * 1024 * 1024) {
      setErrorMessage('File size exceeds the 200MB policy upload limit.');
      return;
    }

    setErrorMessage(null);
    setSelectedFile(file);
    setCompletedAnalysis(null);
    setVideoMetaInfo(null);
    setLiveVideoStatus(null);

    // Create preview
    if (
      file.type.startsWith('image/') ||
      file.type.startsWith('video/') ||
      /\.(mp4|avi|mov|mkv|webm|jpe?g|png|webp|bmp|svg)$/i.test(file.name)
    ) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      setIsVideoPlaying(false);
    }
  };

  const handleStartCamera = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Live camera capture is not supported in this browser.', 'warning');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
      streamRef.current = stream;
      setIsCameraActive(true);
      setTimeout(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          liveVideoRef.current.play().catch(() => {});
        }
      }, 60);
      showToast('Live CCTV / Webcam feed connected.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Camera permission denied or unavailable.', 'error');
    }
  };

  const handleStopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
  };

  const handleCaptureCameraFrame = () => {
    const videoEl = liveVideoRef.current;
    if (!videoEl) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth || 1280;
    canvas.height = videoEl.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `CCTV_Live_Capture_${Date.now()}.png`, { type: 'image/png' });
      handleStopCamera();
      setErrorMessage(null);
      setSelectedFile(file);
      setCompletedAnalysis(null);
      setPreviewUrl(URL.createObjectURL(file));
      showToast('Live frame captured. Click Upload & Run YOLOv8 Analysis to inspect.', 'success');
    }, 'image/png');
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  // Preset quick tester: Loads real full-color industrial workplace images
  const handleLoadSample = async (sampleType: 'construction' | 'auto' | 'warehouse' | 'chemical') => {
    let mockName = '';
    let mockIndustry = '';
    let mockSite = '';
    let mockZone = '';
    let sampleUrl = '';

    if (sampleType === 'construction') {
      mockName = 'Construction_Site_Helmet_Check.jpg';
      mockIndustry = 'Construction Sites';
      mockSite = 'Apex Construction Site B';
      mockZone = 'ZONE-4B-CRANE';
      sampleUrl = liveDetectionPhoto;
    } else if (sampleType === 'auto') {
      mockName = 'Plant_Safety_Engineer_Full_PPE.jpg';
      mockIndustry = 'Automobile Assembly Lines';
      mockSite = 'Detroit Auto Works Plant 3';
      mockZone = 'CELL-WELD-08';
      sampleUrl = compliantWorkerPhoto;
    } else if (sampleType === 'warehouse') {
      mockName = 'Warehouse_Aisle_Vest_Inspection.jpg';
      mockIndustry = 'Warehouses and Logistics Centers';
      mockSite = 'Central Distribution Hub 1';
      mockZone = 'AISLE-12-HIGHBAY';
      sampleUrl = vestViolationPhoto;
    } else {
      mockName = 'Production_Floor_Inspection.jpg';
      mockIndustry = 'Industrial Production Units';
      mockSite = 'Nova Chemical Synthesis Complex';
      mockZone = 'UNIT-CAT-03';
      sampleUrl = compliantWorkerPhoto;
    }

    try {
      const res = await fetch(sampleUrl);
      const blob = await res.blob();
      const file = new File([blob], mockName, { type: blob.type || 'image/jpeg' });
      setIndustry(mockIndustry);
      setSiteName(mockSite);
      setLocationCode(mockZone);
      handleFileChange(file);
    } catch (e) {
      console.error('Failed to fetch sample image', e);
    }
  };

  const handleUploadAndAnalyze = async () => {
    if (!selectedFile) {
      setErrorMessage('Please select or drop an image or video file to analyze.');
      return;
    }

    if (pollIntervalRef.current) {
      window.clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    setIsUploading(true);
    setErrorMessage(null);
    setCompletedAnalysis(null);
    setLiveVideoStatus(null);
    setUploadProgress(5);

    const activePPE = Object.entries(requiredPPE)
      .filter(([_, enabled]) => enabled)
      .map(([name]) => name);

    const formData = new FormData();
    formData.append('mediaFile', selectedFile);
    formData.append('siteName', siteName);
    formData.append('industry', industry);
    formData.append('locationCode', locationCode);
    formData.append('department', department);
    formData.append('notes', notes);
    formData.append('requiredPPE', activePPE.join(','));
    formData.append('confidenceThreshold', confidenceThreshold.toString());
    formData.append('samplingRate', samplingRate.toString());
    formData.append('autoAnalyze', 'true');

    if (isSelectedVideo(selectedFile)) {
      formData.append('async', 'true');
      setCurrentStep('Uploading video stream to SafeGuard.AI server...');
      try {
        const uploadRes = await api.uploadVideoWithProgress(formData, (pct) => {
          setUploadProgress(Math.max(5, Math.min(25, Math.round(pct * 0.25))));
          setCurrentStep(`Uploading video file (${pct}%)...`);
        });

        const mediaId = uploadRes.mediaId;
        setUploadProgress(28);
        setCurrentStep('Video uploaded. Extracting frames & running real AI PPE detection...');

        const pollOnce = async () => {
          try {
            const st = await api.getVideoStatus(mediaId);
            setLiveVideoStatus(st);
            const scaledProgress = Math.max(28, Math.min(99, st.progress || 28));
            setUploadProgress(st.status === 'completed' ? 100 : scaledProgress);
            setCurrentStep(st.message || 'Processing video frames...');

            if (st.status === 'completed') {
              if (pollIntervalRef.current) {
                window.clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
              }
              const targetAnalysisId = st.analysisId || mediaId;
              setIsUploading(false);
              setCompletedAnalysis({
                analysisId: targetAnalysisId,
                mediaId,
                reportNumber: `RPT-${new Date().getFullYear()}-${(targetAnalysisId || 'VID').slice(-5).toUpperCase()}`,
              });
              loadVideoHistory();
              showToast('Video PPE analysis complete! Opening Video Analysis Report...', 'success');
              if (targetAnalysisId && onAnalysisComplete) {
                setTimeout(() => onAnalysisComplete(targetAnalysisId), 600);
              }
            } else if (st.status === 'failed') {
              if (pollIntervalRef.current) {
                window.clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
              }
              const errMsg = st.error || st.message || 'Video inference failed. No synthetic detections were generated.';
              setIsUploading(false);
              setErrorMessage(errMsg);
              loadVideoHistory();
              showToast(errMsg, 'error');
            }
          } catch (pollErr: any) {
            if (pollIntervalRef.current) {
              window.clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
            }
            const errMsg = pollErr?.message || 'Lost connection while polling video analysis progress.';
            setIsUploading(false);
            setErrorMessage(errMsg);
          }
        };

        await pollOnce();
        pollIntervalRef.current = window.setInterval(pollOnce, 1000);
      } catch (err: any) {
        const msg = err.message || 'Video upload failed. Check server diagnostics.';
        setErrorMessage(msg);
        showToast(msg, 'error');
        setIsUploading(false);
      }
      return;
    }

    // Standard Image Upload & Inference Flow (preserved intact)
    setUploadProgress(15);
    setCurrentStep('Stage 1: Uploading workplace surveillance media & validating resolution...');

    try {
      setUploadProgress(40);
      setCurrentStep('Stage 2: YOLOv8 PPE detection — evaluating workers, helmets, vests, gloves & boots...');

      const res = await api.uploadMedia(formData);

      setUploadProgress(70);
      setCurrentStep('Stage 3: Document Intelligence + RAG — cross-referencing violations with OSHA standards...');
      await new Promise((r) => setTimeout(r, 450));

      setUploadProgress(90);
      setCurrentStep('Stage 4: Generating complete 8-section AI Safety Inspection Report & export formats (DOCX/PDF)...');
      await new Promise((r) => setTimeout(r, 400));

      setUploadProgress(100);
      setCurrentStep('Analysis complete! Opening individual inspection report...');

      const targetAnalysisId = res.analysisId || res.mediaId;

      setIsUploading(false);
      setCompletedAnalysis({
        analysisId: targetAnalysisId,
        mediaId: res.mediaId,
        reportNumber: `RPT-${new Date().getFullYear()}-${(targetAnalysisId || 'NEW').slice(-5).toUpperCase()}`,
        result: res.analysisResult,
      });

      showToast('YOLOv8 safety analysis complete! Opening inspection report...', 'success');
      if (targetAnalysisId && onAnalysisComplete) {
        setTimeout(() => {
          onAnalysisComplete(targetAnalysisId);
        }, 600);
      }
    } catch (err: any) {
      const msg = err.message || 'Analysis pipeline failed. Check server logs.';
      setErrorMessage(msg);
      showToast(msg, 'error');
      setIsUploading(false);
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    try {
      await api.deleteVideo(videoId);
      setConfirmDeleteId(null);
      setVideoHistory((prev) => prev.filter((v) => v.id !== videoId));
      showToast('Video and its frame detections deleted.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to delete video', 'error');
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* AI Workflow Stepper Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 text-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            {mediaMode === 'video' ? (
              <FileVideo className="w-4 h-4 text-sky-600" />
            ) : mediaMode === 'image' ? (
              <FileImage className="w-4 h-4 text-teal-600" />
            ) : (
              <Sparkles className="w-4 h-4 text-teal-600" />
            )}
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
              {mediaMode === 'image'
                ? 'SafeGuard.AI · Image Detection (YOLOv8 Snapshot Audit)'
                : mediaMode === 'video'
                ? 'SafeGuard.AI · Video Detection (CCTV & Live Stream Inspection)'
                : 'SafeGuard.AI · Integrated End-to-End AI Safety Workflow'}
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            {mediaMode === 'image'
              ? 'High-resolution worker & PPE bounding-box detection'
              : mediaMode === 'video'
              ? 'Multi-frame temporal worker tracking & PPE verification'
              : 'Automated PPE audit + regulatory cross-check'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 flex flex-col justify-between">
            <span className="text-[10px] text-teal-700 font-bold uppercase">Step 1</span>
            <span className="font-semibold text-slate-900 mt-1">Upload Media</span>
            <span className="text-[10px] text-slate-600">Image / Video Surveillance</span>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <span className="text-[10px] text-slate-500 font-bold uppercase">Step 2</span>
            <span className="font-semibold text-slate-900 mt-1">YOLOv8 Detection</span>
            <span className="text-[10px] text-slate-500">Workers, Helmets, Vests, Gloves</span>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <span className="text-[10px] text-slate-500 font-bold uppercase">Step 3</span>
            <span className="font-semibold text-slate-900 mt-1">Doc Intelligence + RAG</span>
            <span className="text-[10px] text-slate-500">Compare Violations vs Docs</span>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <span className="text-[10px] text-slate-500 font-bold uppercase">Step 4</span>
            <span className="font-semibold text-slate-900 mt-1">Inspection Report</span>
            <span className="text-[10px] text-slate-500">8-Section PDF / DOCX</span>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <span className="text-[10px] text-slate-500 font-bold uppercase">Step 5</span>
            <span className="font-semibold text-slate-900 mt-1">Knowledge Assistant</span>
            <span className="text-[10px] text-slate-500">Ask Safety &amp; OSHA Questions</span>
          </div>
        </div>
      </div>

      {/* Completed Analysis Workflow Card */}
      {completedAnalysis && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-6 text-slate-900 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-200/80 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-700">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  Complete AI Safety Inspection Report Generated
                  <span className="px-2 py-0.5 rounded bg-white text-teal-700 font-mono text-xs border border-teal-200">
                    {completedAnalysis.reportNumber}
                  </span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  YOLOv8 PPE detection completed and cross-referenced with OSHA Safety Standards via Document Intelligence RAG.
                </p>
              </div>
            </div>

            <button
              onClick={() => {
                setCompletedAnalysis(null);
                setSelectedFile(null);
                setPreviewUrl(null);
              }}
              className="text-xs text-slate-600 hover:text-slate-900 underline self-start sm:self-auto cursor-pointer"
            >
              Analyze Another Media
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {onNavigateToInspectionReport && (
              <button
                onClick={() => onNavigateToInspectionReport(completedAnalysis.analysisId)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs transition-all cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Open 8-Section AI Safety Report</span>
              </button>
            )}

            <a
              href={`/api/reports/${completedAnalysis.analysisId}/export/pdf`}
              download={`Safety_Report_${completedAnalysis.reportNumber}.pdf`}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF</span>
            </a>

            <a
              href={`/api/reports/${completedAnalysis.analysisId}/export/excel`}
              download={`Safety_Report_${completedAnalysis.reportNumber}.xlsx`}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel</span>
            </a>

            <a
              href={`/api/reports/${completedAnalysis.analysisId}/export/docx`}
              download={`Safety_Report_${completedAnalysis.reportNumber}.docx`}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Download DOCX</span>
            </a>

            <a
              href={`/api/reports/${completedAnalysis.analysisId}/export/csv`}
              download={`Safety_Report_${completedAnalysis.reportNumber}.csv`}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 font-medium text-xs transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Export CSV</span>
            </a>

            <button
              onClick={() => onAnalysisComplete(completedAnalysis.analysisId)}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 font-medium text-xs transition-colors cursor-pointer"
            >
              <Layers className="w-4 h-4 text-amber-600" />
              <span>Detection Bounding Box Grid</span>
            </button>

            {onNavigateToKnowledgeAssistant && (
              <button
                onClick={onNavigateToKnowledgeAssistant}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 font-medium text-xs transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-indigo-600" />
                <span>Ask AI Knowledge Assistant</span>
              </button>
            )}
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-3">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Grid: Upload Zone + Pre-Analysis Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Drag & Drop Zone (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center text-center transition-all bg-white ${
              isDragOver
                ? 'border-teal-500 bg-teal-50/20'
                : selectedFile
                ? 'border-emerald-400 bg-emerald-50/10'
                : 'border-slate-300 hover:border-slate-400'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={
                mediaMode === 'image'
                  ? '.jpg,.jpeg,.png,.webp,.bmp,.svg'
                  : mediaMode === 'video'
                  ? '.mp4,.avi,.mov,.mkv,.webm'
                  : '.jpg,.jpeg,.png,.webp,.bmp,.svg,.mp4,.avi,.mov,.mkv,.webm'
              }
              onChange={(e) => e.target.files?.[0] && handleFileChange(e.target.files[0])}
              className="hidden"
            />

            {selectedFile ? (
              <div className="w-full space-y-4">
                <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex items-center gap-3 text-left">
                    <div className="w-10 h-10 rounded-lg bg-teal-600 text-white flex items-center justify-center">
                      {isSelectedVideo(selectedFile) ? (
                        <FileVideo className="w-5 h-5" />
                      ) : (
                        <FileImage className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 truncate max-w-[260px]">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · {selectedFile.type || 'Media Asset'}
                        {videoMetaInfo
                          ? ` · ${videoMetaInfo.duration.toFixed(1)}s (${videoMetaInfo.width}×${videoMetaInfo.height})`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setPreviewUrl(null);
                      setVideoMetaInfo(null);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-slate-200 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Media Preview Box */}
                {previewUrl && (
                  <div className="space-y-2.5">
                    <div className="relative rounded-xl overflow-hidden bg-slate-100 max-h-72 flex items-center justify-center border border-slate-200">
                      {isSelectedVideo(selectedFile) ? (
                        <video
                          ref={videoPreviewRef}
                          src={previewUrl}
                          controls
                          onLoadedMetadata={(e) => {
                            const v = e.currentTarget;
                            if (v.duration && isFinite(v.duration)) {
                              setVideoMetaInfo({
                                duration: v.duration,
                                width: v.videoWidth || 0,
                                height: v.videoHeight || 0,
                              });
                            }
                          }}
                          onPlay={() => setIsVideoPlaying(true)}
                          onPause={() => setIsVideoPlaying(false)}
                          onEnded={() => setIsVideoPlaying(false)}
                          className="max-h-72 w-auto object-contain"
                        />
                      ) : (
                        <img src={previewUrl} alt="Preview" className="max-h-64 w-auto object-contain" />
                      )}
                    </div>

                    {isSelectedVideo(selectedFile) && (
                      <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                        <span className="font-medium text-slate-600">
                          Stream Playback Controls: <strong className="text-slate-900">{isVideoPlaying ? 'Running' : 'Paused'}</strong>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              videoPreviewRef.current?.play();
                              setIsVideoPlaying(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>Start</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              videoPreviewRef.current?.pause();
                              setIsVideoPlaying(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer"
                          >
                            <Pause className="w-3 h-3" />
                            <span>Pause</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (videoPreviewRef.current) {
                                videoPreviewRef.current.pause();
                                videoPreviewRef.current.currentTime = 0;
                              }
                              setIsVideoPlaying(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
                          >
                            <Square className="w-3 h-3" />
                            <span>Stop</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : isCameraActive ? (
              <div className="w-full space-y-3">
                <div className="relative rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                  <video
                    ref={liveVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full max-h-64 object-contain"
                  />
                  <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-600 text-white text-[10px] font-bold">
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                    LIVE CAMERA FEED
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleCaptureCameraFrame}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Capture Frame for PPE Detection</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleStopCamera}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    <VideoOff className="w-3.5 h-3.5" />
                    <span>Stop Camera</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 py-6">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600 shadow-xs">
                  {mediaMode === 'video' ? (
                    <FileVideo className="w-8 h-8" />
                  ) : (
                    <UploadCloud className="w-8 h-8" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {mediaMode === 'image'
                      ? 'Drag and drop workplace image here'
                      : mediaMode === 'video'
                      ? 'Drag and drop CCTV or workplace video here'
                      : 'Drag and drop workplace media here'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {mediaMode === 'image'
                      ? 'Supports high-resolution JPG, PNG, WEBP, BMP, and SVG frames'
                      : mediaMode === 'video'
                      ? 'Supports MP4, AVI, MOV, MKV, and WEBM video streams (up to 200MB)'
                      : 'Supports high-resolution JPG, PNG, WEBP, BMP, and MP4/AVI/MOV/MKV video'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {mediaMode === 'image'
                      ? 'Browse Image Files'
                      : mediaMode === 'video'
                      ? 'Browse Video Files'
                      : 'Browse Local Files'}
                  </button>

                  {mediaMode === 'video' && (
                    <button
                      type="button"
                      onClick={handleStartCamera}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Connect Live Camera</span>
                    </button>
                  )}
                </div>

                {mediaMode !== 'video' && (
                  <div className="pt-4 border-t border-slate-100">
                    <p className="text-[11px] font-medium text-slate-500 mb-2">
                      Or load an industrial test frame:
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoadSample('construction')}
                        className="px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium transition-colors cursor-pointer"
                      >
                        Crane Rigging
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadSample('auto')}
                        className="px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium transition-colors cursor-pointer"
                      >
                        Welding Cell
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadSample('warehouse')}
                        className="px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium transition-colors cursor-pointer"
                      >
                        Warehouse Aisle
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Progress / Running state */}
          {isUploading && (
            <div className="p-4 bg-white border border-teal-200 rounded-xl space-y-3 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium gap-2">
                <span className="text-teal-900 flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-teal-600 shrink-0" />
                  <span>{currentStep}</span>
                </span>
                <span className="text-teal-700 font-bold shrink-0">{uploadProgress}%</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-teal-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              {liveVideoStatus && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-1">
                  <span>
                    Stage: <strong className="text-slate-900 uppercase font-mono">{liveVideoStatus.stage.replace(/_/g, ' ')}</strong>
                  </span>
                  {liveVideoStatus.totalFramesToProcess > 0 && (
                    <span className="font-mono font-semibold text-teal-700">
                      Frames Analyzed: {liveVideoStatus.framesProcessed} / {liveVideoStatus.totalFramesToProcess}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Inspection & Policy Controls (5 cols) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-teal-600" />
              Pre-Analysis Policy &amp; Site Configuration
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Parameters used to evaluate worker safety and associate PPE detections
            </p>
          </div>

          {/* Industry & Site */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Industrial Workplace Environment
              </label>
              <select
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-teal-500"
              >
                <option value="Construction Sites">Construction Sites</option>
                <option value="Automobile Manufacturing">Automobile Manufacturing</option>
                <option value="Automobile Assembly Lines">Automobile Assembly Lines</option>
                <option value="Industrial Production Units">Industrial Production Units</option>
                <option value="Warehouses and Logistics Centers">Warehouses and Logistics Centers</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Site / Facility Name
                </label>
                <input
                  type="text"
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Zone / Location Code
                </label>
                <input
                  type="text"
                  value={locationCode}
                  onChange={(e) => setLocationCode(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                />
              </div>
            </div>
          </div>

          {/* Required PPE Checklist */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Mandatory PPE Policy for this Zone:
            </label>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { id: 'helmet', label: 'Safety Hardhat / Helmet' },
                { id: 'vest', label: 'High-Vis Reflective Vest' },
                { id: 'gloves', label: 'Cut / Chemical Gloves' },
                { id: 'safety_shoes', label: 'Steel-Toe Safety Boots' },
                { id: 'goggles', label: 'Protective Safety Goggles' },
                { id: 'mask', label: 'Dust / Gas Face Mask' },
              ].map((item) => (
                <label
                  key={item.id}
                  className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer hover:bg-slate-100 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={requiredPPE[item.id] || false}
                    onChange={(e) =>
                      setRequiredPPE({ ...requiredPPE, [item.id]: e.target.checked })
                    }
                    className="rounded text-teal-600 focus:ring-teal-500 w-3.5 h-3.5"
                  />
                  <span className="text-slate-800 text-[11px] font-medium">{item.label}</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-teal-700 bg-teal-50 border border-teal-200 p-2 rounded-lg mt-2 flex items-center gap-1.5">
              <span className="font-bold">Strict OSHA 1910.138 Rule:</span>
              Bare hands or missing safety gloves are flagged as immediate high-priority violations.
            </p>
          </div>

          {/* Model Confidence Slider */}
          <div>
            <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
              <span>YOLOv8 Confidence Threshold:</span>
              <span className="font-mono text-teal-600 font-bold">{Math.round(confidenceThreshold * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.25"
              max="0.90"
              step="0.05"
              value={confidenceThreshold}
              onChange={(e) => setConfidenceThreshold(parseFloat(e.target.value))}
              className="w-full accent-teal-600 cursor-pointer"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Higher confidence reduces false alarms; lower confidence detects occluded gear.
            </p>
          </div>

          {/* Video Frame Sampling Rate */}
          {(mediaMode === 'video' || isSelectedVideo(selectedFile)) && (
            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                <span>Video Frame Extraction Rate:</span>
                <span className="font-mono text-teal-600 font-bold">{samplingRate} frame/sec</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="3.0"
                step="0.5"
                value={samplingRate}
                onChange={(e) => setSamplingRate(parseFloat(e.target.value))}
                className="w-full accent-teal-600 cursor-pointer"
              />
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Inspection Notes / Shift Details (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Scaffolding erection check during morning high-wind advisory..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-teal-500"
            />
          </div>

          {/* Action CTA */}
          <button
            type="button"
            disabled={!selectedFile || isUploading}
            onClick={handleUploadAndAnalyze}
            className="w-full py-2.5 px-4 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-semibold tracking-wide transition-colors flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {isUploading ? (
              <span>{isSelectedVideo(selectedFile) ? 'Processing Video Frames...' : 'Running Inference Pipeline...'}</span>
            ) : (
              <>
                <span>
                  {isSelectedVideo(selectedFile)
                    ? 'Upload & Analyze Video Frames'
                    : 'Upload & Run YOLOv8 Analysis'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Previously Analyzed Videos History (visible on Video Detection page) */}
      {mediaMode === 'video' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Film className="w-4 h-4 text-blue-600" />
                Previously Analyzed Videos
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]">
                  {videoHistory.length}
                </span>
              </h3>
              <p className="text-xs text-slate-500">
                Uploaded workplace surveillance streams, frame-level worker counts, and RAG-indexed reports
              </p>
            </div>
            <button
              type="button"
              onClick={loadVideoHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingVideos ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {videoHistory.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-xs text-slate-500">
              <FileVideo className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="font-semibold text-slate-700">No videos analyzed yet</p>
              <p>Upload an MP4, AVI, MOV, MKV, or WEBM clip above to extract frames and run real PPE detection.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {videoHistory.map((vid) => {
                const violations = vid.confirmed_violations ?? 0;
                const score = Math.round(vid.safety_score ?? 0);
                const isFailed = vid.status === 'failed';
                const isProcessing = vid.status === 'processing';

                return (
                  <article
                    key={vid.id}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs flex flex-col justify-between"
                  >
                    <div className="relative aspect-video bg-slate-100 border-b border-slate-100 overflow-hidden">
                      {vid.processed_path ? (
                        <img
                          src={vid.processed_path}
                          alt={vid.original_name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                          <FileVideo className="w-8 h-8" />
                          <span className="text-[11px] font-medium uppercase">{vid.status}</span>
                        </div>
                      )}

                      <span
                        className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          isFailed
                            ? 'bg-red-600 text-white'
                            : isProcessing
                            ? 'bg-amber-500 text-white'
                            : violations > 0
                            ? 'bg-red-600 text-white'
                            : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {isFailed
                          ? 'Failed'
                          : isProcessing
                          ? 'Processing'
                          : violations > 0
                          ? `${violations} Violation${violations === 1 ? '' : 's'}`
                          : 'Compliant'}
                      </span>

                      {vid.duration_sec !== undefined && vid.duration_sec > 0 && (
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-900/80 text-white font-mono text-[10px] font-semibold inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {Number(vid.duration_sec).toFixed(1)}s
                        </span>
                      )}
                    </div>

                    <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                      <div>
                        <p title={vid.original_name} className="text-xs font-bold text-slate-900 truncate">
                          {vid.original_name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {vid.site_name} · {new Date(vid.created_at).toLocaleString()}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-center bg-slate-50 rounded-lg p-2 border border-slate-100 text-[10px]">
                        <div>
                          <span className="text-slate-500 block">Frames</span>
                          <strong className="font-mono text-slate-900">{vid.frames_analyzed ?? 0}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Workers</span>
                          <strong className="font-mono text-slate-900">{vid.unique_workers ?? vid.total_persons ?? 0}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Safety</span>
                          <strong className={`font-mono ${isFailed ? 'text-red-600' : score >= 85 ? 'text-emerald-700' : 'text-red-600'}`}>
                            {isFailed ? 'Err' : `${score}%`}
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                        {vid.analysis_id && !isFailed ? (
                          <button
                            type="button"
                            onClick={() => onAnalysisComplete(vid.analysis_id!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Video Report</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {isProcessing ? 'Analyzing...' : 'No report generated'}
                          </span>
                        )}

                        {confirmDeleteId === vid.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteVideo(vid.id)}
                              className="px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(vid.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="Delete video and analysis"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
