import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ScanBarcode, Search, X, AlertCircle } from 'lucide-react';
import type { SwissmedicPackItem } from '../../types';
import {
  extractGtinFromBarcode,
  lookupSwissmedicByGtin,
} from '../../services/swissmedicService';

interface BarcodeScannerModalProps {
  open: boolean;
  medicationHint?: string;
  mode?: 'add_box' | 'select_pack';
  onClose: () => void;
  onConfirm: (pack: SwissmedicPackItem) => void;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  medicationHint,
  mode = 'add_box',
  onClose,
  onConfirm,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [lastScannedRaw, setLastScannedRaw] = useState<string | null>(null);
  const [matchedPack, setMatchedPack] = useState<SwissmedicPackItem | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setManualCode('');
      setLastScannedRaw(null);
      setMatchedPack(null);
      setNotFoundCode(null);
      setCameraError(null);
    }
    return () => {
      stopCamera();
    };
  }, [open]);

  const handleLookupCode = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    setLastScannedRaw(cleaned);
    const found = lookupSwissmedicByGtin(cleaned);
    if (found) {
      setMatchedPack(found);
      setNotFoundCode(null);
      stopCamera();
    } else {
      setMatchedPack(null);
      setNotFoundCode(extractGtinFromBarcode(cleaned) ?? cleaned);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setNotFoundCode(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'La caméra n’est pas disponible dans ce navigateur. Saisissez le code GTIN/EAN-13 manuellement ci-dessous.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError(
        'Accès à la caméra refusé ou indisponible. Vous pouvez saisir le code GTIN manuellement.'
      );
      stopCamera();
    }
  };

  useEffect(() => {
    if (!cameraActive || !open) return;

    if (typeof window.BarcodeDetector !== 'function') {
      return;
    }

    const detector = new window.BarcodeDetector({
      formats: ['ean_13', 'ean_8', 'data_matrix', 'code_128', 'qr_code'],
    });

    const interval = window.setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      try {
        const codes = await detector.detect(video);
        const firstRaw = codes.find((c) => c.rawValue)?.rawValue;
        if (firstRaw) {
          setManualCode(firstRaw);
          handleLookupCode(firstRaw);
        }
      } catch {
        // Ignore single frame detection errors
      }
    }, 450);

    return () => window.clearInterval(interval);
  }, [cameraActive, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Scanner un code-barres médicament"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ScanBarcode className="h-5 w-5 text-medical-600 dark:text-medical-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Scan boîte (GTIN / DataMatrix)
              </h3>
              {medicationHint && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Médicament : {medicationHint}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          {/* Zone caméra */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-700">
            {cameraActive ? (
              <div className="relative aspect-video w-full">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-28 w-56 rounded-lg border-2 border-emerald-400/90 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute bottom-2 right-2 rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Arrêter caméra
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-6 text-center">
                <Camera className="h-8 w-8 text-slate-400" />
                <p className="text-xs text-slate-300">
                  Pointez la caméra sur le code-barres EAN-13 ou le DataMatrix de la boîte.
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-medical-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-medical-700"
                >
                  <Camera className="h-4 w-4" />
                  Activer la caméra
                </button>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}

          {/* Saisie manuelle GTIN / DataMatrix */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Ou saisir / coller le code GTIN-13 / DataMatrix
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLookupCode(manualCode);
                  }
                }}
                placeholder="Ex: 7680554270016 ou (01)07680..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-medical-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => handleLookupCode(manualCode)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600"
              >
                <Search className="h-3.5 w-3.5" />
                Chercher
              </button>
            </div>
          </div>

          {/* Résultat trouvé */}
          {matchedPack && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                    {matchedPack.nom} — {matchedPack.dosage}
                  </p>
                  <p className="mt-0.5 text-emerald-800 dark:text-emerald-300">
                    {matchedPack.forme} • Boîte de{' '}
                    <strong>
                      {matchedPack.taille_emballage} {matchedPack.unite}
                    </strong>
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-emerald-700/90 dark:text-emerald-400/90">
                    GTIN : {matchedPack.gtin}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onConfirm(matchedPack);
                  onClose();
                }}
                className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {mode === 'add_box'
                  ? `Ajouter +${matchedPack.taille_emballage} ${matchedPack.unite} au stock`
                  : `Appliquer ce conditionnement (${matchedPack.taille_emballage} ${matchedPack.unite})`}
              </button>
            </div>
          )}

          {/* Code inconnu */}
          {notFoundCode && (
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs text-orange-800 dark:border-orange-800/60 dark:bg-orange-950/40 dark:text-orange-200">
              <p className="font-medium">
                Code <span className="font-mono">{notFoundCode}</span> non trouvé dans le
                référentiel Swissmedic local.
              </p>
              {lastScannedRaw && lastScannedRaw !== notFoundCode && (
                <p className="mt-1 text-[11px] opacity-80">Code brut lu : {lastScannedRaw}</p>
              )}
              <p className="mt-1 text-[11px]">
                Vous pouvez ajuster la taille de boîte manuellement ou importer la liste complète
                Swissmedic via <code>scripts/import-swissmedic.js</code>.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
