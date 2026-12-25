import { GoogleGenAI, Type } from '@google/genai';
import { evaluateHeuristicReviewAuthenticity } from '../utils/platformLogic.ts';

const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || /^(?:MY_|YOUR_|REPLACE_|<)/i.test(apiKey)) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

export interface AiReviewAnalysisResult {
  authenticityScore: number;
  moderationStatus: 'published' | 'quarantined';
  flags: string[];
  moderationNote: string;
}

export async function analyzeReviewWithGemini(params: {
  vendorName: string;
  reviewText: string;
  tasteRating: number;
  cleanlinessRating: number;
  serviceRating: number;
  valueRating: number;
  hasVerifiedVisit: boolean;
  distanceMetersAtScan: number;
  existingReviewTexts: string[];
}): Promise<AiReviewAnalysisResult> {
  const heuristic = evaluateHeuristicReviewAuthenticity({
    reviewText: params.reviewText,
    tasteRating: params.tasteRating,
    cleanlinessRating: params.cleanlinessRating,
    serviceRating: params.serviceRating,
    valueRating: params.valueRating,
    hasVerifiedVisit: params.hasVerifiedVisit,
    existingReviewsTextsForVendor: params.existingReviewTexts,
  });

  // If heuristic already caught duplicate content or missing visit, quarantine immediately
  if (heuristic.moderationStatus === 'quarantined') {
    return {
      authenticityScore: heuristic.authenticityScore,
      moderationStatus: 'quarantined',
      flags: heuristic.flags,
      moderationNote: heuristic.summary,
    };
  }

  const ai = getAiClient();
  if (!ai) {
    return {
      authenticityScore: heuristic.authenticityScore,
      moderationStatus: heuristic.moderationStatus,
      flags: heuristic.flags,
      moderationNote: heuristic.summary,
    };
  }

  try {
    const prompt = `Analyse this hyperlocal food vendor customer review for authenticity, spam/bot behaviour, and rating consistency.
Vendor: ${params.vendorName}
Verified QR Visit Completed: ${params.hasVerifiedVisit} (Scanned at ${params.distanceMetersAtScan}m from stall)
Ratings (1-5): Taste=${params.tasteRating}, Cleanliness=${params.cleanlinessRating}, Service=${params.serviceRating}, Value=${params.valueRating}
Review Text: "${params.reviewText}"
Existing review count: ${params.existingReviewTexts.length}.

Rules:
- Do not quarantine a genuine negative review just because the rating is low if the text is specific and visit-verified.
- Quarantine only if there is spam, gibberish, repetitive bot phrasing, coordinated manipulation, or contradiction with visit verification.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an AI Trust & Moderation Auditor for a hyperlocal street-food discovery platform. Return structured JSON.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            authenticityScore: {
              type: Type.INTEGER,
              description: '0 to 100 score representing review genuineness',
            },
            shouldQuarantine: {
              type: Type.BOOLEAN,
              description: 'True only if suspicious, fake, duplicate, or spam',
            },
            flags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Detected risk flags if any',
            },
            moderationNote: {
              type: Type.STRING,
              description: 'Concise 1-sentence audit explanation',
            },
          },
          required: [
            'authenticityScore',
            'shouldQuarantine',
            'flags',
            'moderationNote',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const score = Math.max(
      10,
      Math.min(
        100,
        Number(parsed.authenticityScore ?? heuristic.authenticityScore)
      )
    );
    const shouldQuarantine = Boolean(parsed.shouldQuarantine) || score < 55;

    return {
      authenticityScore: score,
      moderationStatus: shouldQuarantine ? 'quarantined' : 'published',
      flags: Array.isArray(parsed.flags) ? parsed.flags : heuristic.flags,
      moderationNote: parsed.moderationNote || heuristic.summary,
    };
  } catch (err) {
    console.warn('Gemini review analysis fallback used.');
    return {
      authenticityScore: heuristic.authenticityScore,
      moderationStatus: heuristic.moderationStatus,
      flags: heuristic.flags,
      moderationNote: heuristic.summary,
    };
  }
}

export interface AiComplaintAnalysisResult {
  severity: 'low' | 'medium' | 'high' | 'critical';
  credibilityScore: number;
  patternAnalysis: string;
  recommendation: string;
}

export async function analyzeComplaintWithGemini(params: {
  vendorName: string;
  category: string;
  title: string;
  description: string;
  hasVerifiedVisit: boolean;
  hasEvidencePhoto: boolean;
  previousComplaintsSummary: Array<{
    category: string;
    status: string;
    customerId: string;
  }>;
}): Promise<AiComplaintAnalysisResult> {
  // Deterministic baseline
  const sameCategoryCount = params.previousComplaintsSummary.filter(
    (c) => c.category === params.category && c.status !== 'dismissed'
  ).length;
  const independentCustomers = new Set(
    params.previousComplaintsSummary.map((c) => c.customerId)
  ).size;

  let baseSeverity: 'low' | 'medium' | 'high' | 'critical' = 'medium';
  if (
    ['hygiene_issue', 'stale_food', 'hygiene', 'food quality'].includes(
      params.category
    )
  ) {
    baseSeverity = sameCategoryCount >= 2 ? 'critical' : 'high';
  } else if (params.category === 'overcharging') {
    baseSeverity = 'medium';
  }

  let baseCredibility = 65;
  if (params.hasVerifiedVisit) baseCredibility += 20;
  if (params.hasEvidencePhoto) baseCredibility += 10;

  const fallbackResult: AiComplaintAnalysisResult = {
    severity: baseSeverity,
    credibilityScore: Math.min(98, baseCredibility),
    patternAnalysis:
      sameCategoryCount > 0
        ? `Matches ${sameCategoryCount} prior '${params.category}' report(s) across ${independentCustomers} independent customer(s).`
        : `First reported '${params.category}' incident for this vendor. No repetitive pattern established yet.`,
    recommendation:
      baseSeverity === 'critical' || baseSeverity === 'high'
        ? 'Escalate to Admin for document & hygiene verification; request official vendor response within 24h. Do not auto-penalize public rating until admin confirms policy violation.'
        : 'Notify vendor for official clarification and monitor for repeat independent reports.',
  };

  const ai = getAiClient();
  if (!ai) {
    return fallbackResult;
  }

  try {
    const prompt = `Analyse this customer complaint submitted against food vendor "${params.vendorName}".
Category: ${params.category}
Title: "${params.title}"
Description: "${params.description}"
Backed by Verified QR Visit: ${params.hasVerifiedVisit}
Supporting Photo Attached: ${params.hasEvidencePhoto}
Prior reports in the same category: ${sameCategoryCount}. Distinct prior customers: ${independentCustomers}.

Rules:
- Never recommend automatically destroying a vendor's rating from a single unverified complaint.
- Assess severity ('low', 'medium', 'high', 'critical'), credibilityScore (0-100), patternAnalysis, and moderation recommendation.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an AI Complaint Intelligence Engine for a hyperlocal food discovery platform. Output JSON only.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            severity: {
              type: Type.STRING,
              description: 'One of: low, medium, high, critical',
            },
            credibilityScore: {
              type: Type.INTEGER,
              description: 'Credibility score from 0 to 100',
            },
            patternAnalysis: {
              type: Type.STRING,
              description:
                'Analysis of whether this matches historical complaints or appears isolated/suspicious',
            },
            recommendation: {
              type: Type.STRING,
              description:
                'Actionable recommendation for admin and vendor response workflow',
            },
          },
          required: [
            'severity',
            'credibilityScore',
            'patternAnalysis',
            'recommendation',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const validSeverities = ['low', 'medium', 'high', 'critical'];
    const sev = validSeverities.includes(parsed.severity)
      ? (parsed.severity as 'low' | 'medium' | 'high' | 'critical')
      : fallbackResult.severity;

    return {
      severity: sev,
      credibilityScore: Math.max(
        10,
        Math.min(
          100,
          Number(parsed.credibilityScore ?? fallbackResult.credibilityScore)
        )
      ),
      patternAnalysis: parsed.patternAnalysis || fallbackResult.patternAnalysis,
      recommendation: parsed.recommendation || fallbackResult.recommendation,
    };
  } catch (err) {
    console.warn('Gemini complaint analysis fallback used.');
    return fallbackResult;
  }
}
