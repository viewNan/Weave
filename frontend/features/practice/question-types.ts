import { demoMode } from '../../shared/demo.ts';

/** Suggested question types. The personal site stores these values and translates them when shown. */
const questionTypes = ['经历行动型', '判断选择型', '质询压力型', '观点假设型'];
type Translate = (message: string) => string;

/** The demo suggests its quiz styles in the visitor's language instead, so the stored values never appear there. */
export const suggestedTypes = (t: Translate, demo = demoMode) => demo ? questionTypes.map(type => t(type)) : questionTypes;
export const withSuggestedTypes = (text: string, t: Translate, demo = demoMode) => demo ? questionTypes.reduce((result, type) => result.replaceAll(type, t(type)), text) : text;
