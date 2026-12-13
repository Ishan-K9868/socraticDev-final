import { useEffect, useRef, useState } from 'react';
import { graphragAPI } from '../../services';
import { useStore } from '../../store/useStore';
import type { ProjectFile } from '../../utils/projectAnalyzer';

export function useProjectSource() {
    const [notice, setNotice] = useState('');
    const serial = useRef(0);
    useEffect(
        () => () => {
            serial.current++;
        },
        [],
    );
    async function openSource(file: ProjectFile) {
        const ticket = ++serial.current;
        const state = useStore.getState();
        const id = state.projectContext?.id;
        if (!id) return;
        let content = file.content;
        setNotice('');
        try {
            if (
                content === undefined ||
                content.startsWith(
                    '// File content preview is unavailable for GitHub uploads',
                )
            ) {
                const token = sessionStorage.getItem('preview:' + id);
                if (!token) {
                    setNotice(
                        'This upload has no source snapshot in this tab. Reset and import it again to enable previews.',
                    );
                    return;
                }
                setNotice('Opening ' + file.name + '…');
                content = await graphragAPI.getProjectSource(
                    id,
                    file.path,
                    token,
                );
                if (
                    ticket !== serial.current ||
                    useStore.getState().projectContext?.id !== id
                )
                    return;
                state.updateFileContent(file.id, content);
            }
            const doc = state.openDocumentFromProjectFile(file.id);
            setNotice('');
            if (doc) return { doc, content };
        } catch {
            if (ticket === serial.current)
                setNotice(
                    'Could not open this file. Retry or re-import if the snapshot expired. Previews support up to 512 KiB.',
                );
        }
    }
    return { notice, openSource };
}
