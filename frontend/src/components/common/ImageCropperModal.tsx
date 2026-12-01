import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface ImageCropperModalProps {
  file: File;
  shape?: 'square' | 'circle';
  outputSize?: number;
  title?: string;
  onCancel: () => void;
  onConfirm: (blob: Blob) => Promise<void> | void;
}

const FRAME_SIZE = 280;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

export function ImageCropperModal({
  file,
  shape = 'square',
  outputSize = 800,
  title,
  onCancel,
  onConfirm,
}: ImageCropperModalProps) {
  const { t } = useTranslation();

  const [imageUrl, setImageUrl] = useState<string>('');
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setImageUrl(objectUrl);
    setNaturalSize(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  function getDisplayedDimensions(nextZoom: number) {
    if (!naturalSize) return { dispW: FRAME_SIZE, dispH: FRAME_SIZE };
    const baseScale = Math.max(
      FRAME_SIZE / naturalSize.width,
      FRAME_SIZE / naturalSize.height
    );
    return {
      dispW: naturalSize.width * baseScale * nextZoom,
      dispH: naturalSize.height * baseScale * nextZoom,
    };
  }

  function clampOffset(nextX: number, nextY: number, nextZoom: number) {
    const { dispW, dispH } = getDisplayedDimensions(nextZoom);
    const maxX = Math.max(0, (dispW - FRAME_SIZE) / 2);
    const maxY = Math.max(0, (dispH - FRAME_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextX)),
      y: Math.min(maxY, Math.max(-maxY, nextY)),
    };
  }

  function handleZoomChange(nextZoom: number) {
    const clampedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
  }

  function handleReset() {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!naturalSize) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
    };
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.pointerX;
    const dy = e.clientY - dragStartRef.current.pointerY;
    setOffset(
      clampOffset(
        dragStartRef.current.offsetX + dx,
        dragStartRef.current.offsetY + dy,
        zoom
      )
    );
  }

  function handlePointerUp() {
    setIsDragging(false);
    dragStartRef.current = null;
  }

  async function handleConfirm() {
    const img = imgRef.current;
    if (!img || !naturalSize) return;

    setSubmitting(true);
    try {
      const { dispW, dispH } = getDisplayedDimensions(zoom);
      const ratio = outputSize / FRAME_SIZE;

      const canvas = document.createElement('canvas');
      canvas.width = outputSize;
      canvas.height = outputSize;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outputSize, outputSize);

      const dx = ((FRAME_SIZE - dispW) / 2 + offset.x) * ratio;
      const dy = ((FRAME_SIZE - dispH) / 2 + offset.y) * ratio;

      ctx.drawImage(img, dx, dy, dispW * ratio, dispH * ratio);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.88)
      );

      if (blob) {
        await onConfirm(blob);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const { dispW, dispH } = getDisplayedDimensions(zoom);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3.5">
          <h2 className="text-base font-bold text-gray-900">
            {title || t('upload.cropTitle')}
          </h2>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="cursor-pointer text-gray-400 hover:text-gray-700 disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex flex-col items-center p-5">
          <p className="mb-3 flex items-center gap-1.5 text-xs text-gray-500">
            <Move size={14} className="text-brand-primary" />
            {t('upload.dragHint')}
          </p>

          {/* Área interativa de recorte */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: FRAME_SIZE, height: FRAME_SIZE }}
            className={`relative select-none touch-none overflow-hidden bg-gray-900 ring-2 ring-brand-primary ${
              shape === 'circle' ? 'rounded-full' : 'rounded-lg'
            } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          >
            {imageUrl && (
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Preview"
                draggable={false}
                onLoad={(e) => {
                  const target = e.currentTarget;
                  setNaturalSize({
                    width: target.naturalWidth,
                    height: target.naturalHeight,
                  });
                }}
                style={{
                  position: 'absolute',
                  width: `${dispW}px`,
                  height: `${dispH}px`,
                  left: `${(FRAME_SIZE - dispW) / 2 + offset.x}px`,
                  top: `${(FRAME_SIZE - dispH) / 2 + offset.y}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                  opacity: naturalSize ? 1 : 0,
                }}
              />
            )}

            {/* Grade guia (3x3) para alinhamento */}
            {shape === 'square' && (
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                <div className="border-b border-r border-white/30" />
                <div className="border-b border-r border-white/30" />
                <div className="border-b border-white/30" />
                <div className="border-b border-r border-white/30" />
                <div className="border-b border-r border-white/30" />
                <div className="border-b border-white/30" />
                <div className="border-r border-white/30" />
                <div className="border-r border-white/30" />
                <div />
              </div>
            )}
          </div>

          {/* Controles de Zoom */}
          <div className="mt-5 flex w-full max-w-[280px] items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.15)}
              disabled={zoom <= MIN_ZOOM || submitting}
              className="cursor-pointer rounded p-1 text-gray-600 hover:bg-gray-100 disabled:opacity-40"
              aria-label={t('upload.zoomOut')}
            >
              <ZoomOut size={18} />
            </button>

            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.05}
              value={zoom}
              disabled={submitting}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              className="flex-1 cursor-pointer accent-brand-primary"
            />

            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.15)}
              disabled={zoom >= MAX_ZOOM || submitting}
              className="cursor-pointer rounded p-1 text-gray-600 hover:bg-gray-100 disabled:opacity-40"
              aria-label={t('upload.zoomIn')}
            >
              <ZoomIn size={18} />
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={submitting}
              title={t('upload.reset')}
              className="cursor-pointer rounded p-1 text-gray-500 hover:bg-gray-100"
            >
              <RotateCcw size={16} />
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-gray-100 bg-gray-50 px-5 py-3.5">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="cursor-pointer rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {t('upload.cancel')}
          </button>
          <button
            type="button"
            disabled={submitting || !naturalSize}
            onClick={handleConfirm}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-primary px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:opacity-60"
          >
            <Check size={16} />
            {submitting ? t('upload.uploading') : t('upload.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}