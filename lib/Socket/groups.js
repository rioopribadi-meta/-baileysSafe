import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
import { WAMessageAddressingMode, WAMessageStubType } from '../Types/index.js';
import { generateMessageIDV2, unixTimestampSeconds } from '../Utils/index.js';
import { getBinaryNodeChild, getBinaryNodeChildren, getBinaryNodeChildString, isLidUser, isPnUser, isJidGroup, jidDecode, jidEncode, jidNormalizedUser } from '../WABinary/index.js';
import { makeChatsSocket } from './chats.js';
export const makeGroupsSocket = (config) => {
    const sock = makeChatsSocket(config);
    const { authState, ev, query, upsertMessage, signalRepository } = sock;
    const groupQuery = async (jid, type, content) => query({
        tag: 'iq',
        attrs: {
            type,
            xmlns: 'w:g2',
            to: jid
        },
        content
    });
    const storeParticipantMappings = async (participants) => {
        if (!participants?.length || !signalRepository?.lidMapping) return;
        const pairs = [];
        for (const p of participants) {
            if (p.lid && p.id && p.lid.endsWith('@lid') && p.id.endsWith('@s.whatsapp.net')) {
                pairs.push({ lid: p.lid, pn: p.id });
            }
        }
        if (pairs.length) {
            await signalRepository.lidMapping.storeLIDPNMappings(pairs).catch(() => {});
        }
    };
    const groupMetadata = async (jid) => {
        const result = await groupQuery(jid, 'get', [{ tag: 'query', attrs: { request: 'interactive' } }]);
        const metadata = extractGroupMetadata(result);
        // Store participant LID→PN mappings for mention resolution
        storeParticipantMappings(metadata.participants).catch(() => {});
        return metadata;
    };
    const groupFetchAllParticipating = async () => {
        const result = await query({
            tag: 'iq',
            attrs: {
                to: '@g.us',
                xmlns: 'w:g2',
                type: 'get'
            },
            content: [
                {
                    tag: 'participating',
                    attrs: {},
                    content: [
                        { tag: 'participants', attrs: {} },
                        { tag: 'description', attrs: {} }
                    ]
                }
            ]
        });
        const data = {};
        const groupsChild = getBinaryNodeChild(result, 'groups');
        if (groupsChild) {
            const groups = getBinaryNodeChildren(groupsChild, 'group');
            for (const groupNode of groups) {
                const meta = extractGroupMetadata({
                    tag: 'result',
                    attrs: {},
                    content: [groupNode]
                });
                // Store participant LID→PN mappings for mention resolution
                storeParticipantMappings(meta.participants).catch(() => {});
                data[meta.id] = meta;
            }
        }
        // TODO: properly parse LID / PN DATA
        sock.ev.emit('groups.update', Object.values(data));
        return data;
    };
    sock.ws.on('CB:ib,,dirty', async (node) => {
        const { attrs } = getBinaryNodeChild(node, 'dirty');
        if (attrs.type !== 'groups') {
            return;
        }
        await groupFetchAllParticipating();
        await sock.cleanDirtyBits('groups');
    });
    return {
        ...sock,
        groupQuery,
        groupMetadata,
        groupCreate: async (subject, participants) => {
            const key = generateMessageIDV2();
            const result = await groupQuery('@g.us', 'set', [
                {
                    tag: 'create',
                    attrs: {
                        subject,
                        key
                    },
                    content: participants.map(jid => ({
                        tag: 'participant',
                        attrs: { jid }
                    }))
                }
            ]);
            return extractGroupMetadata(result);
        },
        groupLeave: async (id) => {
            await groupQuery('@g.us', 'set', [
                {
                    tag: 'leave',
                    attrs: {},
                    content: [{ tag: 'group', attrs: { id } }]
                }
            ]);
        },
        groupUpdateSubject: async (jid, subject) => {
            await groupQuery(jid, 'set', [
                {
                    tag: 'subject',
                    attrs: {},
                    content: Buffer.from(subject, 'utf-8')
                }
            ]);
        },
        groupRequestParticipantsList: async (jid) => {
            const result = await groupQuery(jid, 'get', [
                {
                    tag: 'membership_approval_requests',
                    attrs: {}
                }
            ]);
            const node = getBinaryNodeChild(result, 'membership_approval_requests');
            const participants = getBinaryNodeChildren(node, 'membership_approval_request');
            return participants.map(v => v.attrs);
        },
        groupRequestParticipantsUpdate: async (jid, participants, action) => {
            const result = await groupQuery(jid, 'set', [
                {
                    tag: 'membership_requests_action',
                    attrs: {},
                    content: [
                        {
                            tag: action,
                            attrs: {},
                            content: participants.map(jid => ({
                                tag: 'participant',
                                attrs: { jid }
                            }))
                        }
                    ]
                }
            ]);
            const node = getBinaryNodeChild(result, 'membership_requests_action');
            const nodeAction = getBinaryNodeChild(node, action);
            const participantsAffected = getBinaryNodeChildren(nodeAction, 'participant');
            return participantsAffected.map(p => {
                return { status: p.attrs.error || '200', jid: p.attrs.jid };
            });
        },
        groupParticipantsUpdate: async (jid, participants, action) => {
            let resolvedParticipants = participants;
            let isLidGroup = false;
            try {
                const meta = await groupMetadata(jid);
                isLidGroup = meta.addressingMode === WAMessageAddressingMode.LID;
                if (isLidGroup && signalRepository?.lidMapping) {
                    resolvedParticipants = await Promise.all(participants.map(async (p) => {
                        if (isPnUser(p)) {
                            const lidResult = await signalRepository.lidMapping.getLIDForPN(p);
                            if (lidResult) return jidNormalizedUser(lidResult);
                        }
                        return p;
                    }));
                }
            }
            catch {}
            let result;
            try {
                result = await groupQuery(jid, 'set', [
                    {
                        tag: action,
                        attrs: {},
                        content: resolvedParticipants.map(jid => ({
                            tag: 'participant',
                            attrs: { jid }
                        }))
                    }
                ]);
            }
            catch (err) {
                // Handle WhatsApp account restriction errors gracefully
                if (err?.message === 'account_reachout_restricted' ||
                    err?.data === 500 ||
                    (err?.output?.statusCode === 500 && err?.message?.includes('reachout'))) {
                    console.warn('[WARN] groupParticipantsUpdate: account_reachout_restricted - akun dibatasi WhatsApp, skip operasi ini.');
                    // Return participants with restricted status instead of crashing
                    return participants.map(p => ({ status: 'account_reachout_restricted', jid: p }));
                }
                throw err;
            }
            const node = getBinaryNodeChild(result, action);
            const participantsAffected = getBinaryNodeChildren(node, 'participant');
            return await Promise.all(participantsAffected.map(async (p) => {
                let returnJid = p.attrs.jid;
                if (isPnUser(returnJid) && signalRepository?.lidMapping) {
                    const pn = await signalRepository.lidMapping.getPNForLID(returnJid);
                    if (pn) returnJid = jidNormalizedUser(pn);
                }
                return { status: p.attrs.error || '200', jid: returnJid, content: p };
            }));
        },
        groupUpdateDescription: async (jid, description) => {
            const metadata = await groupMetadata(jid);
            const prev = metadata.descId ?? null;
            await groupQuery(jid, 'set', [
                {
                    tag: 'description',
                    attrs: {
                        ...(description ? { id: generateMessageIDV2() } : { delete: 'true' }),
                        ...(prev ? { prev } : {})
                    },
                    content: description ? [{ tag: 'body', attrs: {}, content: Buffer.from(description, 'utf-8') }] : undefined
                }
            ]);
        },
        groupInviteCode: async (jid) => {
            const result = await groupQuery(jid, 'get', [{ tag: 'invite', attrs: {} }]);
            const inviteNode = getBinaryNodeChild(result, 'invite');
            return inviteNode?.attrs.code;
        },
        groupRevokeInvite: async (jid) => {
            const result = await groupQuery(jid, 'set', [{ tag: 'invite', attrs: {} }]);
            const inviteNode = getBinaryNodeChild(result, 'invite');
            return inviteNode?.attrs.code;
        },
        groupAcceptInvite: async (code) => {
            const results = await groupQuery('@g.us', 'set', [{ tag: 'invite', attrs: { code } }]);
            const result = getBinaryNodeChild(results, 'group');
            return result?.attrs.jid;
        },
        /**
         * revoke a v4 invite for someone
         * @param groupJid group jid
         * @param invitedJid jid of person you invited
         * @returns true if successful
         */
        groupRevokeInviteV4: async (groupJid, invitedJid) => {
            const result = await groupQuery(groupJid, 'set', [
                { tag: 'revoke', attrs: {}, content: [{ tag: 'participant', attrs: { jid: invitedJid } }] }
            ]);
            return !!result;
        },
        /**
         * accept a GroupInviteMessage
         * @param key the key of the invite message, or optionally only provide the jid of the person who sent the invite
         * @param inviteMessage the message to accept
         */
        groupAcceptInviteV4: ev.createBufferedFunction(async (key, inviteMessage) => {
            key = typeof key === 'string' ? { remoteJid: key } : key;
            const results = await groupQuery(inviteMessage.groupJid, 'set', [
                {
                    tag: 'accept',
                    attrs: {
                        code: inviteMessage.inviteCode,
                        expiration: inviteMessage.inviteExpiration.toString(),
                        admin: key.remoteJid
                    }
                }
            ]);
            // if we have the full message key
            // update the invite message to be expired
            if (key.id) {
                // create new invite message that is expired
                inviteMessage = proto.Message.GroupInviteMessage.fromObject(inviteMessage);
                inviteMessage.inviteExpiration = 0;
                inviteMessage.inviteCode = '';
                ev.emit('messages.update', [
                    {
                        key,
                        update: {
                            message: {
                                groupInviteMessage: inviteMessage
                            }
                        }
                    }
                ]);
            }
            // generate the group add message
            await upsertMessage({
                key: {
                    remoteJid: inviteMessage.groupJid,
                    id: generateMessageIDV2(sock.user?.id),
                    fromMe: false,
                    participant: key.remoteJid
                },
                messageStubType: WAMessageStubType.GROUP_PARTICIPANT_ADD,
                messageStubParameters: [JSON.stringify(authState.creds.me)],
                participant: key.remoteJid,
                messageTimestamp: unixTimestampSeconds()
            }, 'notify');
            return results.attrs.from;
        }),
        groupGetInviteInfo: async (code) => {
            const results = await groupQuery('@g.us', 'get', [{ tag: 'invite', attrs: { code } }]);
            return extractGroupMetadata(results);
        },
        groupToggleEphemeral: async (jid, ephemeralExpiration) => {
            const content = ephemeralExpiration
                ? { tag: 'ephemeral', attrs: { expiration: ephemeralExpiration.toString() } }
                : { tag: 'not_ephemeral', attrs: {} };
            await groupQuery(jid, 'set', [content]);
        },
        groupSettingUpdate: async (jid, setting) => {
            await groupQuery(jid, 'set', [{ tag: setting, attrs: {} }]);
        },
        groupMemberAddMode: async (jid, mode) => {
            await groupQuery(jid, 'set', [{ tag: 'member_add_mode', attrs: {}, content: mode }]);
        },
        groupJoinApprovalMode: async (jid, mode) => {
            await groupQuery(jid, 'set', [
                { tag: 'membership_approval_mode', attrs: {}, content: [{ tag: 'group_join', attrs: { state: mode } }] }
            ]);
        },
        groupFetchAllParticipating
    };
};
export const extractGroupMetadata = (result) => {
    const group = getBinaryNodeChild(result, 'group');
    if (!group) {
        // Mirror WAWeb: surface server/client errors with their code+text instead of crashing.
        const errorNode = getBinaryNodeChild(result, 'error');
        if (errorNode) {
            const code = errorNode.attrs.code ? +errorNode.attrs.code : 500;
            const text = errorNode.attrs.text || 'group metadata query failed';
            throw new Boom(text, { statusCode: code, data: errorNode });
        }
        throw new Boom('Invalid group metadata response: missing <group> node', { data: result });
    }
    if (!group.attrs.id) {
        throw new Boom('Invalid group metadata response: missing group id', { data: group });
    }
    const descChild = getBinaryNodeChild(group, 'description');
    let desc;
    let descId;
    let descOwner;
    let descOwnerPn;
    let descOwnerUsername;
    let descTime;
    if (descChild) {
        desc = getBinaryNodeChildString(descChild, 'body');
        const rawDescOwner = descChild.attrs.participant ? jidNormalizedUser(descChild.attrs.participant) : undefined;
        descOwnerPn = descChild.attrs.participant_pn ? jidNormalizedUser(descChild.attrs.participant_pn) : undefined;
        descOwnerUsername = descChild.attrs.participant_username || undefined;
        // If descOwner is @lid, resolve to @s.whatsapp.net via descOwnerPn
        descOwner =  isPnUser(rawDescOwner) && descOwnerPn ? descOwnerPn : rawDescOwner;
        descTime = +descChild.attrs.t;
        descId = descChild.attrs.id;
    }
    const groupId = group.attrs.id.includes('@') ? group.attrs.id : jidEncode(group.attrs.id, 'g.us');
    const eph = getBinaryNodeChild(group, 'ephemeral')?.attrs.expiration;
    const memberAddMode = getBinaryNodeChildString(group, 'member_add_mode') === 'all_member_add';
    // Resolve subjectOwner: prefer @s.whatsapp.net (s_o_pn) when s_o is @lid
    const rawSubjectOwner = group.attrs.s_o ? jidNormalizedUser(group.attrs.s_o) : undefined;
    const subjectOwnerPn = group.attrs.s_o_pn ? jidNormalizedUser(group.attrs.s_o_pn) : undefined;
    const subjectOwner = isPnUser(rawSubjectOwner) && subjectOwnerPn ? subjectOwnerPn : rawSubjectOwner;
    // Resolve owner: prefer @s.whatsapp.net (creator_pn) when creator is @lid
    const rawOwner = group.attrs.creator ? jidNormalizedUser(group.attrs.creator) : undefined;
    const ownerPn = group.attrs.creator_pn ? jidNormalizedUser(group.attrs.creator_pn) : undefined;
    const owner = isPnUser(rawOwner) && ownerPn ? ownerPn : rawOwner;
    const metadata = {
        id: groupId,
        notify: group.attrs.notify,
        addressingMode: group.attrs.addressing_mode === 'lid' ? WAMessageAddressingMode.LID : WAMessageAddressingMode.PN,
        subject: group.attrs.subject,
        subjectOwner,
        subjectOwnerPn,
        subjectOwnerUsername: group.attrs.s_o_username,
        subjectTime: +group.attrs.s_t,
        size: group.attrs.size ? +group.attrs.size : getBinaryNodeChildren(group, 'participant').length,
        creation: +group.attrs.creation,
        owner,
        ownerPn,
        ownerUsername: group.attrs.creator_username || undefined,
        owner_country_code: group.attrs.creator_country_code,
        desc,
        descId,
        descOwner,
        descOwnerPn,
        descOwnerUsername,
        descTime,
        linkedParent: getBinaryNodeChild(group, 'linked_parent')?.attrs.jid || undefined,
        restrict: !!getBinaryNodeChild(group, 'locked'),
        announce: !!getBinaryNodeChild(group, 'announcement'),
        isCommunity: !!getBinaryNodeChild(group, 'parent'),
        isCommunityAnnounce: !!getBinaryNodeChild(group, 'default_sub_group'),
        joinApprovalMode: !!getBinaryNodeChild(group, 'membership_approval_mode'),
        memberAddMode,
        participants: getBinaryNodeChildren(group, 'participant').map(({ attrs }) => {
            const rawJid = attrs.jid ? jidNormalizedUser(attrs.jid) : undefined;
            if (!rawJid) return null;
            const phonePn = attrs.phone_number ? jidNormalizedUser(attrs.phone_number) : undefined;
            const lidAttr = attrs.lid ? jidNormalizedUser(attrs.lid) : undefined;
            // When participant is @lid, resolve id to @s.whatsapp.net and store @lid in lid field
            if (isLidUser(rawJid) && isPnUser(phonePn)) {
                return {
                    id: phonePn,
                    phoneNumber: phonePn,
                    lid: rawJid,
                    username: attrs.participant_username || attrs.username || undefined,
                    admin: (attrs.type || null)
                };
            }
            // When participant is @lid but no phone_number attr, fallback: use user number as @s.whatsapp.net
            if (isLidUser(rawJid) && !phonePn) {
                const decoded = jidDecode(rawJid);
                const resolvedPn = decoded?.user ? jidEncode(decoded.user, 's.whatsapp.net') : rawJid;
                return {
                    id: resolvedPn,
                    phoneNumber: resolvedPn,
                    lid: rawJid,
                    username: attrs.participant_username || attrs.username || undefined,
                    admin: (attrs.type || null)
                };
            }
            // When participant is already @s.whatsapp.net, attach lid if present
            return {
                id: rawJid,
                phoneNumber: rawJid,
                lid: isPnUser(rawJid) && isLidUser(lidAttr) ? lidAttr : undefined,
                username: attrs.participant_username || attrs.username || undefined,
                admin: (attrs.type || null)
            };
        }).filter(Boolean),
        ephemeralDuration: eph ? +eph : undefined
    };
    return metadata;
};
//# sourceMappingURL=groups.js.map