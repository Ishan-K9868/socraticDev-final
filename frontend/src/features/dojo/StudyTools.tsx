import { useState } from 'react';
import { useSRS } from '../srs/useSRS';
import { generateFlashcardsWithGemini } from '../../services/gemini';
import GeneratedCardReviewModal from '../srs/GeneratedCardReviewModal';
import { SocraticDebatePanel, useSocraticDebate, type DebateContext } from './debate';

export default function StudyTools({ context }: { context: DebateContext }) {
    const { addGeneratedCards } = useSRS();
    const [response, setResponse] = useState<Awaited<ReturnType<typeof generateFlashcardsWithGemini>>>();
    const [loading, setLoading] = useState(false);
    const [status, setStatus] = useState('');
    const [answer, setAnswer] = useState('');
    const debateContext = { ...context, userAnswer: answer };
    const debate = useSocraticDebate(debateContext);

    async function cards() {
        setLoading(true);
        setStatus('');
        try {
            setResponse(
                await generateFlashcardsWithGemini({
                    source: 'dojo',
                    challengeType: context.challengeType,
                    topic: context.topic,
                    languageHint: context.language,
                    count: 3,
                    content: [
                        'Make three revision cards covering the concept, a likely mistake and an application.',
                        context.topic,
                        context.code,
                        context.challengeState,
                    ]
                        .filter(Boolean)
                        .join('\n'),
                })
            );
        } catch {
            setStatus('Could not make cards. Please try again.');
        } finally {
            setLoading(false);
        }
    }
    return (
        <>
            <div className="dj-tools dj-study">
                <button
                    className="dj-link"
                    onClick={() => {
                        const fields = document.querySelectorAll<HTMLInputElement>(
                            '.dj-board textarea, .dj-board input[type=text], .dj-template input'
                        );
                        setAnswer(
                            Array.from(fields)
                                .map((f) => f.value)
                                .join(' ')
                        );
                        debate.openDebate('challenge');
                    }}
                >
                    Discuss with AI →
                </button>
                <button className="dj-link" disabled={loading} onClick={cards}>
                    {loading ? 'Generating…' : 'Generate flashcards'}
                </button>
                <span role="status">{status}</span>
            </div>
            <div className="dj-popups">
                {response && (
                    <GeneratedCardReviewModal
                        open
                        cards={response.cards}
                        engine={response.engine}
                        title="Review Dojo flashcards"
                        fallbackReason={response.fallbackReason}
                        loading={loading}
                        onClose={() => setResponse(undefined)}
                        onSave={(items) => {
                            const result = addGeneratedCards(items, 'dojo');
                            setStatus(
                                result.inserted +
                                    ' saved · ' +
                                    result.duplicates +
                                    ' duplicates · ' +
                                    result.rejected +
                                    ' rejected'
                            );
                            setResponse(undefined);
                        }}
                        onRegenerate={cards}
                    />
                )}
                <SocraticDebatePanel
                    isOpen={debate.isOpen}
                    messages={debate.messages}
                    phase={debate.phase}
                    debateMode={debate.debateMode}
                    context={debateContext}
                    isLoading={debate.isLoading}
                    error={debate.error}
                    onSendMessage={debate.sendMessage}
                    onClose={debate.closeDebate}
                    onReset={debate.resetDebate}
                />
            </div>
        </>
    );
}
