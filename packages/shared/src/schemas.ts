import { z } from 'zod';
import { BLEND_MODES } from './blend-modes.js';

const Vec2Schema = z.object({ x: z.number().finite(), y: z.number().finite() });

const WarpPointSchema=z.object({x:z.number().finite().min(0).max(1),y:z.number().finite().min(0).max(1)});
const WarpSchema=z.tuple([WarpPointSchema,WarpPointSchema,WarpPointSchema,WarpPointSchema]).refine(q=>q.every((a,i)=>{const b=q[(i+1)%4]!,c=q[(i+2)%4]!;return (b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)>1e-7;}),'Perspective corners must form a clockwise convex frame.');

const TransformSchema = z.object({
  position: Vec2Schema,
  scale: Vec2Schema,
  rotation: z.number().finite(),
  anchor: Vec2Schema,
});

const RGBASchema = z.tuple([
  z.number().finite().min(0).max(1),
  z.number().finite().min(0).max(1),
  z.number().finite().min(0).max(1),
  z.number().finite().min(0).max(1),
]);

const LayerCommonSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  visible: z.boolean(),
  locked: z.boolean(),
  opacity: z.number().finite().min(0).max(1),
  blendMode: z.enum(BLEND_MODES),
  transform: TransformSchema,
  parentId: z.string().nullable(),
  maskBitmapId: z.string().nullable(),
});

const ImageLayerSchema = LayerCommonSchema.extend({
  type: z.literal('image'),
  bitmapId: z.string().min(1),
  sourceWidth: z.number().finite().int().positive(),
  sourceHeight: z.number().finite().int().positive(),
  harmonization: z.object({
    gain: z.tuple([z.number().min(.25).max(4), z.number().min(.25).max(4), z.number().min(.25).max(4)]),
    bias: z.tuple([z.number().min(-255).max(255), z.number().min(-255).max(255), z.number().min(-255).max(255)]),
    strength: z.number().min(0).max(1),
  }).optional(),
  featherPx: z.number().min(0).max(80).optional(),
  adjustments: z.object({
    brightness: z.number().finite().min(-1).max(1),
    contrast: z.number().finite().min(-1).max(1),
    saturation: z.number().finite().min(-1).max(1),
    grayscale: z.number().finite().min(0).max(1),
    sepia: z.number().finite().min(0).max(1),
    blur: z.number().finite().min(0).max(20),
  }).optional(),
});

const TextLayerSchema = LayerCommonSchema.extend({
  type: z.literal('text'),
  text: z.string(),
  fontFamily: z.string().min(1),
  fontWeight: z.number().finite().int().min(100).max(900),
  fontStyle: z.enum(['normal', 'italic']),
  fontSizePx: z.number().finite().positive(),
  letterSpacingEm: z.number().finite(),
  lineHeight: z.number().finite().positive(),
  align: z.enum(['left', 'center', 'right', 'justify']),
  color: RGBASchema,
  webFontUrl: z.string().url().nullable(),
  inkMetrics: z.object({ width: z.number().finite().positive(), height: z.number().finite().positive(), left: z.number().finite(), ascent: z.number().finite() }).optional(),
  outline: z.object({ width: z.number().min(0).max(100), color: RGBASchema }).optional(),
  shadow: z.object({ blur: z.number().min(0).max(100), x: z.number().min(-500).max(500), y: z.number().min(-500).max(500), color: RGBASchema }).optional(),
  typographyVersion: z.literal(2).optional(),
  fontAxes: z.record(z.string().length(4), z.number().finite()).optional(),
  kerning: z.enum(['normal', 'none']).optional(),
  ligatures: z.boolean().optional(),
  curve: z.number().finite().min(-160).max(160).optional(),
  warp: WarpSchema.optional(),
  fill: z.object({ kind: z.enum(['linear', 'image']), colorA: RGBASchema, colorB: RGBASchema, angle: z.number().finite(), bitmapId: z.string().optional() }).optional(),
  emboss: z.object({ depth: z.number().min(0).max(20), strength: z.number().min(0).max(1), angle: z.number().finite() }).optional(),
});

const ShapeLayerSchema = LayerCommonSchema.extend({
  type: z.literal('shape'),
  shape: z.enum(['rectangle', 'ellipse', 'polygon', 'path']),
  pathData: z.string().max(2_000_000).optional(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  fill: RGBASchema,
  stroke: RGBASchema,
  strokeWidth: z.number().finite().min(0),
  cornerRadius: z.number().finite().min(0),
  sides: z.number().finite().int().min(3).max(64),
});

const GroupLayerSchema = LayerCommonSchema.extend({
  type: z.literal('group'),
  children: z.array(z.string()),
});

export const LayerSchema = z.discriminatedUnion('type', [
  ImageLayerSchema,
  TextLayerSchema,
  ShapeLayerSchema,
  GroupLayerSchema,
]);

export const DocumentSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  width: z.number().finite().int().positive(),
  height: z.number().finite().int().positive(),
  layerOrder: z.array(z.string()),
  layers: z.record(z.string(), LayerSchema),
  bitmaps: z.record(z.string(), z.string()),
  background: RGBASchema,
  printPpi: z.number().finite().int().min(1).max(1200).optional(),
  fonts: z.record(z.string(), z.object({ family: z.string().min(1), dataUrl: z.string().startsWith('data:'), weight: z.string(), style: z.enum(['normal', 'italic']), originalName: z.string().optional(), source: z.string().optional(), license: z.string().optional(), axes: z.record(z.string(), z.object({ name: z.string(), min: z.number().finite(), default: z.number().finite(), max: z.number().finite() })).optional() })).optional(),
  meta: z.object({
    createdAt: z.string(),
    modifiedAt: z.string(),
    appVersion: z.string(),
  }),
});

export const ProjectFileV1Schema = z.object({
  formatVersion: z.literal(1),
  document: DocumentSchema,
});

export const FontIdentifyRequestSchema = z.object({
  /** base64-encoded PNG data of the cropped text region */
  imageBase64: z.string().min(20),
  /** optional hints */
  hints: z
    .object({
      preferProvider: z.enum(['whatthefont', 'fontspring', 'auto']).optional(),
      maxResults: z.number().finite().int().min(1).max(50).optional(),
    })
    .optional(),
});

export type FontIdentifyRequest = z.infer<typeof FontIdentifyRequestSchema>;

export const AiCutRequestSchema = z.object({
  imageBase64: z.string().min(20),
  /** preferred provider */
  preferProvider: z.enum(['local-onnx', 'remove-bg', 'auto']).optional(),
});

export type AiCutRequest = z.infer<typeof AiCutRequestSchema>;
