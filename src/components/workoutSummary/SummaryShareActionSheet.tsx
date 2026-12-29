/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Share2,
  Copy,
  Check,
  Image as ImageIcon,
  Eye,
  Loader2,
  MessageCircle,
  FileSpreadsheet,
  FileDown,
  Activity,
} from 'lucide-react';
import { WorkoutSessionSummary } from '../../types/workout';
import { ActionSheet, ActionSheetItem } from '../common/ActionSheet';
import { Language } from '../../utils/i18n';
import { logger } from '../../utils/logger';

type TrFn = (pt: string, en: string, es: string) => string;

interface SummaryShareActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  session: WorkoutSessionSummary;
  athleteName: string;
  athleteWeightKg: number;
  language: Language;
  activeTab: 'details' | 'image_card';
  isGenerating: boolean;
  hasCardImage: boolean;
  copied: boolean;
  closeLabel: string;
  tr: TrFn;
  onShareImage: () => void;
  onWhatsAppShare: () => void;
  onOpenImageCardOrDownload: () => void;
  onOpenPdfPreview: () => void;
  onExportCsv: () => void;
  onCopyText: () => void;
  showShareFeedback: (message: string, durationMs?: number, type?: 'success' | 'error') => void;
}

export const SummaryShareActionSheet: React.FC<SummaryShareActionSheetProps> = ({
  isOpen,
  onClose,
  session,
  athleteName,
  athleteWeightKg,
  language,
  activeTab,
  isGenerating,
  hasCardImage,
  copied,
  closeLabel,
  tr,
  onShareImage,
  onWhatsAppShare,
  onOpenImageCardOrDownload,
  onOpenPdfPreview,
  onExportCsv,
  onCopyText,
  showShareFeedback,
}) => {
  return (
    <ActionSheet
      isOpen={isOpen}
      onClose={onClose}
      title={tr('Compartilhar e Exportar', 'Share & Export', 'Compartir y Exportar')}
      subtitle={session.splitName}
      icon={<Share2 className="w-5 h-5 text-emerald-400" />}
      closeLabel={closeLabel}
    >
      <ActionSheetItem
        onClick={() => {
          onClose();
          onShareImage();
        }}
        disabled={isGenerating}
        icon={isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
        title={tr('Compartilhar Imagem do Treino', 'Share Workout Image', 'Compartir Imagen del Entreno')}
        description={tr(
          'Abre o menu nativo do celular somente com a imagem',
          'Opens native share menu with the image only',
          'Abre el menú nativo solo con la imagen'
        )}
        variant="accent"
      />

      <ActionSheetItem
        onClick={() => {
          onClose();
          onWhatsAppShare();
        }}
        icon={<MessageCircle className="w-4 h-4 text-emerald-400" />}
        title={tr('Enviar no WhatsApp', 'Send on WhatsApp', 'Enviar por WhatsApp')}
        description={tr(
          'Resumo formatado pronto para enviar no chat',
          'Formatted summary ready to send in chat',
          'Resumen formateado listo para enviar'
        )}
      />

      <ActionSheetItem
        onClick={() => {
          onClose();
          onOpenImageCardOrDownload();
        }}
        disabled={!hasCardImage && activeTab === 'image_card'}
        icon={<ImageIcon className="w-4 h-4 text-emerald-400" />}
        title={
          activeTab === 'image_card'
            ? tr('Baixar Cartão PNG', 'Download PNG Card', 'Descargar Tarjeta PNG')
            : tr('Cartão PNG (Story 9:16 / Feed)', 'PNG Card (Story 9:16 / Feed)', 'Tarjeta PNG (Story 9:16 / Feed)')
        }
        description={tr(
          'Gera imagem em alta resolução para Stories e Status',
          'High-resolution card ready for Stories and Status',
          'Imagen en alta resolución para Stories'
        )}
      />

      <ActionSheetItem
        onClick={async () => {
          onClose();
          try {
            const { exportCompletedSessionToPDF } = await import('../../utils/pdfExport');
            await Promise.resolve(exportCompletedSessionToPDF(session, athleteName));
            showShareFeedback(
              tr(
                'Relatório em PDF baixado com sucesso!',
                'PDF report downloaded successfully!',
                '¡Informe PDF descargado con éxito!'
              )
            );
          } catch (err) {
            logger.error('Erro ao exportar PDF da sessão:', err);
            showShareFeedback(
              tr(
                'Não foi possível gerar o PDF agora.',
                'Could not generate PDF right now.',
                'No se pudo generar el PDF ahora.'
              ),
              3500,
              'error'
            );
          }
        }}
        icon={<FileDown className="w-4 h-4 text-slate-300" />}
        title={tr('Baixar Relatório PDF A4', 'Download A4 PDF Report', 'Descargar Informe PDF A4')}
        description={tr(
          'Documento completo da sessão com séries e cargas',
          'Full session document with sets and loads',
          'Documento completo de la sesión'
        )}
      />

      <ActionSheetItem
        onClick={() => {
          onClose();
          onOpenPdfPreview();
        }}
        icon={<Eye className="w-4 h-4 text-slate-300" />}
        title={tr('Visualizar / Imprimir Folha A4', 'Preview / Print A4 Sheet', 'Previsualizar / Imprimir Hoja A4')}
        description={tr(
          'Abre a prévia de impressão da sessão concluída',
          'Opens printable preview of completed session',
          'Abre la vista previa de impresión'
        )}
      />

      <ActionSheetItem
        onClick={() => {
          onClose();
          onExportCsv();
        }}
        icon={<FileSpreadsheet className="w-4 h-4 text-slate-300" />}
        title={tr('Exportar Planilha CSV', 'Export CSV Spreadsheet', 'Exportar Hoja CSV')}
        description={tr(
          'Dados da sessão para Excel ou Google Planilhas',
          'Session data for Excel or Google Sheets',
          'Datos para Excel o Google Sheets'
        )}
      />

      <ActionSheetItem
        onClick={async () => {
          onClose();
          try {
            const { downloadTcxFile } = await import('../../utils/healthExport');
            downloadTcxFile([session], athleteWeightKg || 75, 'meutreino-sessao', language);
            showShareFeedback(
              tr(
                'Arquivo .TCX exportado (compatível com Apple Health, Health Connect e Strava)!',
                '.TCX file exported (compatible with Apple Health, Health Connect & Strava)!',
                '¡Archivo .TCX exportado (compatible con Apple Health, Health Connect y Strava)!'
              )
            );
          } catch {
            showShareFeedback(
              tr(
                'Não foi possível exportar o arquivo .TCX.',
                'Could not export .TCX file.',
                'No se pudo exportar el archivo .TCX.'
              ),
              3500,
              'error'
            );
          }
        }}
        icon={<Activity className="w-4 h-4 text-rose-400" />}
        title={tr('Exportar Health / Strava (.TCX)', 'Export Health / Strava (.TCX)', 'Exportar Health / Strava (.TCX)')}
        description={tr(
          'Compatível com Apple Health, Google Health Connect, Strava e Garmin',
          'Compatible with Apple Health, Google Health Connect, Strava & Garmin',
          'Compatible con Apple Health, Google Health Connect, Strava y Garmin'
        )}
      />

      <ActionSheetItem
        onClick={() => {
          onClose();
          onCopyText();
        }}
        icon={copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-slate-300" />}
        title={
          copied
            ? tr('Texto Copiado!', 'Text Copied!', '¡Texto Copiado!')
            : tr('Copiar Resumo em Texto', 'Copy Text Summary', 'Copiar Resumen en Texto')
        }
        description={tr(
          'Copia o resumo completo para colar em qualquer app',
          'Copies full summary to paste anywhere',
          'Copia el resumen completo al portapapeles'
        )}
      />
    </ActionSheet>
  );
};
