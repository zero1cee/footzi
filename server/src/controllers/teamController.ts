import { Response } from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { ADMIN_PANEL_ROLES, ASSIGNABLE_STAFF_ROLES, ROLE_METADATA, StaffRole } from '../config/rbac.js';
import { isSharedDemoAccount } from '../config/demo.js';
import { locationInventoryService } from '../services/locationInventoryService.js';
import { safeServerError } from '../middleware/errorHandler.js';

const createMemberSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  email: z.string().trim().toLowerCase().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  role: z.enum(ASSIGNABLE_STAFF_ROLES),
  phone: z.string().trim().max(24).optional(),
});

const updateRoleSchema = z.object({
  role: z.enum([...ASSIGNABLE_STAFF_ROLES, 'customer']),
});

const serializeMember = (u: any) => ({
  _id: u._id.toString(),
  name: u.name,
  email: u.email,
  role: u.role,
  phone: u.phone || '',
  createdAt: u.createdAt,
  updatedAt: u.updatedAt,
});

export const listTeamMembersAdmin = async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const members = await User.find({ role: { $in: Array.from(ADMIN_PANEL_ROLES) as StaffRole[] } })
      .select('_id name email role phone createdAt updatedAt')
      .sort({ role: 1, createdAt: 1 })
      .lean();

    res.status(200).json({
      members: members.map(serializeMember),
      roles: ROLE_METADATA,
    });
  } catch (error: any) {
    res.status(500).json({ error: safeServerError(error, 'Could not load team members') });
  }
};

export const createTeamMemberAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const data = createMemberSchema.parse(req.body);
    const existing = await User.findOne({ email: data.email }).lean();
    if (existing) {
      res.status(400).json({ error: `An account for ${data.email} already exists.` });
      return;
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const created = await User.create({
      name: data.name,
      email: data.email,
      passwordHash,
      role: data.role,
      phone: data.phone || undefined,
    });

    await locationInventoryService.writeAuditLog({
      action: 'team.member_created',
      entityType: 'team',
      entityId: created._id.toString(),
      entityNumber: created.email,
      actor: { id: req.user?.id, email: req.user?.email, role: req.user?.role },
      summary: `Created ${data.role} account for ${created.email}`,
      after: { role: data.role, name: created.name },
    });

    res.status(201).json({
      message: `Team member ${created.email} added as ${ROLE_METADATA[data.role].label}`,
      member: serializeMember(created),
    });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      res.status(400).json({ error: error.issues[0]?.message || 'Validation failed', details: error.issues });
      return;
    }
    res.status(400).json({ error: error.message || 'Could not create team member' });
  }
};

export const updateTeamMemberRoleAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    if (!mongoose.isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid user id' });
      return;
    }
    const { role: nextRole } = updateRoleSchema.parse(req.body);

    const target = await User.findById(id);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    if (isSharedDemoAccount(target)) {
      res.status(403).json({ error: 'The shared demo account role cannot be modified.' });
      return;
    }

    if (target._id.toString() === req.user?.id && nextRole !== target.role) {
      res.status(400).json({ error: 'You cannot change your own active admin role.' });
      return;
    }

    if (target.role === 'admin' && nextRole !== 'admin') {
      const otherAdmins = await User.countDocuments({ role: 'admin', _id: { $ne: target._id } });
      if (otherAdmins === 0) {
        res.status(400).json({ error: 'At least one owner/admin account must remain active.' });
        return;
      }
    }

    const previousRole = target.role;
    target.role = nextRole;
    await target.save();

    await locationInventoryService.writeAuditLog({
      action: 'team.role_updated',
      entityType: 'team',
      entityId: target._id.toString(),
      entityNumber: target.email,
      actor: { id: req.user?.id, email: req.user?.email, role: req.user?.role },
      summary: `Updated ${target.email} role from ${previousRole} to ${nextRole}`,
      before: { role: previousRole },
      after: { role: nextRole },
    });

    res.status(200).json({
      message:
        nextRole === 'customer'
          ? `Revoked operations access for ${target.email}`
          : `Updated ${target.email} to ${ROLE_METADATA[nextRole].label}`,
      member: serializeMember(target),
    });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      res.status(400).json({ error: error.issues[0]?.message || 'Validation failed', details: error.issues });
      return;
    }
    res.status(400).json({ error: error.message || 'Could not update role' });
  }
};
