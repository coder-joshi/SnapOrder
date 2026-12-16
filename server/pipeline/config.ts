export interface PipelineConfig {
  MIN_SCORE: number;
  MARGIN: number;
  MIN_LEGIBILITY: number;
}

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  MIN_SCORE: 0.5,
  MARGIN: 0.1,
  MIN_LEGIBILITY: 0.55,
};
