export const PRINT_PAPERS = {
  letter: { label: 'US Letter', width: 612, height: 792 },
  a4: { label: 'A4', width: 210 * 72 / 25.4, height: 297 * 72 / 25.4 },
  '4x6': { label: '4 × 6 in', width: 288, height: 432 },
  '5x7': { label: '5 × 7 in', width: 360, height: 504 },
  '8x10': { label: '8 × 10 in', width: 576, height: 720 },
} as const;

export type Paper = 'artwork' | keyof typeof PRINT_PAPERS;
export type PrintPlacement = {
  paper: keyof typeof PRINT_PAPERS;
  landscape: boolean;
  margin: number;
  fit: 'contain' | 'cover';
};

export function printLayout({ paper, landscape, margin, fit }: PrintPlacement, width: number, height: number) {
  const preset = PRINT_PAPERS[paper];
  const pageWidth = landscape ? preset.height : preset.width;
  const pageHeight = landscape ? preset.width : preset.height;
  const innerWidth = pageWidth - margin * 2;
  const innerHeight = pageHeight - margin * 2;
  if (!Number.isFinite(margin) || margin < 0 || innerWidth <= 0 || innerHeight <= 0) {
    throw new Error('The margins leave no room for the artwork.');
  }
  const scale = (fit === 'cover' ? Math.max : Math.min)(innerWidth / width, innerHeight / height);
  return {
    pageWidth, pageHeight, margin, innerWidth, innerHeight, scale,
    x: (pageWidth - width * scale) / 2,
    y: (pageHeight - height * scale) / 2,
  };
}
