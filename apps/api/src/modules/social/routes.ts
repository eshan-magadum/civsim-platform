import { FastifyInstance } from 'fastify';
import { friendRequestSchema, respondFriendSchema, sendMessageSchema } from '@civsim/shared';
import { prisma } from '@civsim/db';
import { authenticate } from '../../utils/auth';
import { AppError } from '../../utils/errors';
import { emitToChannel, emitToUser } from '../../realtime/socket';

export async function socialRoutes(app: FastifyInstance) {
  app.get('/api/social/channels', async () => {
    return prisma.chatChannel.findMany({ orderBy: { slug: 'asc' } });
  });

  app.get('/api/social/channels/:id/messages', { preHandler: [authenticate] }, async (req) => {
    const { id } = req.params as { id: string };
    return prisma.chatMessage.findMany({
      where: { channelId: id },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            role: true,
            profile: { select: { displayName: true, level: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 80,
    });
  });

  app.post('/api/social/channels/:id/messages', {
    preHandler: [authenticate],
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = sendMessageSchema.parse(req.body);

    const channel = await prisma.chatChannel.findUnique({ where: { id } });
    if (!channel) return reply.status(404).send({ error: 'Channel not found' });

    const msg = await prisma.chatMessage.create({
      data: {
        channelId: id,
        userId: req.authUser!.sub,
        content: body.content,
      },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            role: true,
            profile: { select: { displayName: true, level: true } },
          },
        },
      },
    });

    emitToChannel(id, 'chat:message', msg);
    return reply.status(201).send(msg);
  });

  app.get('/api/social/dm/:userId', { preHandler: [authenticate] }, async (req) => {
    const { userId: peerId } = req.params as { userId: string };
    const me = req.authUser!.sub;

    return prisma.directMessage.findMany({
      where: {
        OR: [
          { senderId: me, receiverId: peerId },
          { senderId: peerId, receiverId: me },
        ],
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  });

  app.post('/api/social/dm/:userId', {
    preHandler: [authenticate],
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    const { userId: peerId } = req.params as { userId: string };
    const me = req.authUser!.sub;
    const body = sendMessageSchema.parse(req.body);

    if (peerId === me) throw new AppError(400, 'Cannot message yourself');
    const peer = await prisma.user.findUnique({ where: { id: peerId } });
    if (!peer) throw new AppError(404, 'Recipient not found');

    const dm = await prisma.directMessage.create({
      data: {
        senderId: me,
        receiverId: peerId,
        content: body.content,
      },
    });

    await prisma.notification.create({
      data: {
        userId: peerId,
        type: 'SYSTEM',
        title: `New message from ${req.authUser!.username}`,
        body: body.content.slice(0, 80),
      },
    });

    emitToUser(peerId, 'dm:message', dm);
    emitToUser(me, 'dm:message', dm);
    return reply.status(201).send(dm);
  });

  app.get('/api/social/friends', { preHandler: [authenticate] }, async (req) => {
    const me = req.authUser!.sub;
    const rows = await prisma.friendship.findMany({
      where: {
        OR: [{ requesterId: me }, { addresseeId: me }],
      },
      include: {
        requester: { select: { id: true, username: true, profile: { select: { displayName: true, level: true } } } },
        addressee: { select: { id: true, username: true, profile: { select: { displayName: true, level: true } } } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return rows;
  });

  app.post('/api/social/friends', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.authUser!.sub;
    const body = friendRequestSchema.parse(req.body);

    const target = await prisma.user.findUnique({ where: { username: body.username } });
    if (!target) throw new AppError(404, 'User not found');
    if (target.id === me) throw new AppError(400, 'Cannot add yourself as a friend');

    const existing = await prisma.friendship.findFirst({
      where: {
        OR: [
          { requesterId: me, addresseeId: target.id },
          { requesterId: target.id, addresseeId: me },
        ],
      },
    });
    if (existing) throw new AppError(409, `Friendship already exists (${existing.status})`);

    const friendship = await prisma.friendship.create({
      data: {
        requesterId: me,
        addresseeId: target.id,
        status: 'PENDING',
      },
    });

    await prisma.notification.create({
      data: {
        userId: target.id,
        type: 'FRIEND',
        title: 'New Friend Request',
        body: `${req.authUser!.username} wants to connect with you.`,
      },
    });

    emitToUser(target.id, 'notification:new', { title: 'New Friend Request' });
    return reply.status(201).send(friendship);
  });

  app.patch('/api/social/friends/:id', { preHandler: [authenticate] }, async (req) => {
    const { id } = req.params as { id: string };
    const me = req.authUser!.sub;
    const body = respondFriendSchema.parse(req.body);

    const friendship = await prisma.friendship.findUnique({ where: { id } });
    if (!friendship) throw new AppError(404, 'Friend request not found');
    if (friendship.addresseeId !== me) {
      throw new AppError(403, 'Only the recipient can accept or decline this request');
    }

    return prisma.friendship.update({
      where: { id },
      data: { status: body.action === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED' },
    });
  });

  app.get('/api/social/notifications', { preHandler: [authenticate] }, async (req) => {
    return prisma.notification.findMany({
      where: { userId: req.authUser!.sub },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  });

  app.patch('/api/social/notifications/read-all', { preHandler: [authenticate] }, async (req) => {
    await prisma.notification.updateMany({
      where: { userId: req.authUser!.sub, isRead: false },
      data: { isRead: true },
    });
    return { message: 'All notifications marked as read' };
  });
}
