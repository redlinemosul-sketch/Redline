import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard } from 'lucide-react';
import { Modal } from './Modal';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
  title?: string;
}

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  title = 'مسح الباركود بالكاميرا أو القارئ',
}: BarcodeScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [camError, setCamError] = useState('');
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerId = 'redline-barcode-reader';

  useEffect(() => {
    if (!open) return;
    setCamError('');
    setManualCode('');
    let cancelled = false;

    const startScanner = async () => {
      try {
        await new Promise((r) => setTimeout(r, 150));
        if (cancelled) return;
        const scanner = new Html5Qrcode(containerId);
        scannerRef.current = scanner;
        setScanning(true);
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 250, height: 120 } },
          (decodedText) => {
            if (decodedText && !cancelled) {
              const cleaned = decodedText.trim();
              scanner.stop().catch(() => undefined);
              onDetected(cleaned);
              onClose();
            }
          },
          () => undefined,
        );
      } catch (err) {
        if (!cancelled) {
          setScanning(false);
          setCamError(
            err instanceof Error && err.message.includes('Permission')
              ? 'يرجى السماح بصلاحية الكاميرا في المتصفح أو استخدام قارئ الباركود USB/Bluetooth أدناه.'
              : 'تعذر تشغيل الكاميرا على هذا الجهاز. يمكنك استخدام قارئ الباركود أو إدخال الرقم يدوياً أدناه.',
          );
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => undefined);
        scannerRef.current = null;
      }
      setScanning(false);
    };
  }, [open, onDetected, onClose]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    onDetected(cleaned);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={title} size="md">
      <div className="space-y-5">
        <div className="rounded-xl overflow-hidden border border-slate-200 bg-obsidian-950 min-h-[220px] flex flex-col items-center justify-center relative">
          <div id={containerId} className="w-full" />
          {!scanning && camError && (
            <div className="p-6 text-center text-slate-300 space-y-2">
              <Camera className="w-8 h-8 text-red-500 mx-auto" />
              <p className="text-sm leading-relaxed">{camError}</p>
            </div>
          )}
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-3 pt-2 border-t border-slate-200">
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Keyboard className="w-4 h-4 text-red-600" />
            أو امسح باستخدام قارئ باركود USB / Bluetooth أو اكتب الرقم يدوياً
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              autoFocus
              dir="ltr"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="6281001000011"
              className="flex-1 h-12 px-4 rounded-lg border border-slate-300 font-mono text-base focus:outline-none focus:ring-2 focus:ring-red-600"
            />
            <button
              type="submit"
              className="px-6 h-12 bg-slate-950 text-white font-semibold rounded-lg hover:bg-red-600 transition-colors whitespace-nowrap shrink-0"
            >
              تأكيد
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
