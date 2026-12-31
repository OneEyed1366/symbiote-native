import type { TSType } from '@babel/types';

export type IWrapReturn = (inner: TSType) => TSType;

// Filled by `typeAsDerived` for each hook whose return annotation became a holder
export const derivedHookReturns = new Map<string, IWrapReturn>();
