"use client";

import { TableAction } from "@/components/common/table-action";
import { CheckCircleOutlined, StopOutlined, DeleteOutlined, EditOutlined, KeyOutlined, PlusOutlined, ReloadOutlined, UploadOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Avatar, Button, Card, Empty, Form, Input, Select, Space, Tooltip, Typography, Upload } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { TableSearch, matchesSearch } from "@/components/common/table-search";
import { AvatarCropModal } from "@/components/users/avatar-crop-modal";
import { AdvancedFilterField, AdvancedFiltersDrawer } from "@/components/common/advanced-filters-drawer";

type Role = { id: string; code: string; name: string };
type User = {
  id: string;
  username: string;
  name: string;
  avatarUrl?: string | null;
  status: "ACTIVE" | "INACTIVE";
  mustChangePassword: boolean;
  createdAt: string;
  userRoles: { role: Role }[];
};
type UserForm = { username: string; name: string; password?: string; roleIds: string[] };
type ResetPasswordForm = { temporaryPassword: string; confirmPassword: string };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo completar la operación.");
  return payload.data;
}

function initialsOf(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function UserAvatarField({ user, cloudinaryConfigured, uploading, removing, onUpload, onRemove }: { user: User; cloudinaryConfigured: boolean; uploading: boolean; removing: boolean; onUpload: (file: File) => Promise<unknown>; onRemove: () => Promise<unknown> }) {
  const [cropSelection, setCropSelection] = useState<{ file: File; sourceUrl: string }>();
  useEffect(() => () => { if (cropSelection) URL.revokeObjectURL(cropSelection.sourceUrl); }, [cropSelection]);
  return <>
    <div className="user-avatar-field">
      <Avatar size={64} src={user.avatarUrl ?? undefined} style={{ background: "var(--brand)", flexShrink: 0 }}>{initialsOf(user.name)}</Avatar>
      <Space wrap direction="vertical">
        <Space wrap>
          <Upload
            accept="image/jpeg,image/png,image/webp"
            showUploadList={false}
            disabled={!cloudinaryConfigured || uploading}
            beforeUpload={(file) => {
              if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { toast.error("Solo se permiten imágenes JPEG, PNG o WebP."); return Upload.LIST_IGNORE; }
              if (file.size > 5 * 1024 * 1024) { toast.error("La imagen no puede superar 5 MB."); return Upload.LIST_IGNORE; }
              setCropSelection({ file: file as File, sourceUrl: URL.createObjectURL(file as File) });
              return false;
            }}
          >
            <Button icon={<UploadOutlined />} loading={uploading} disabled={!cloudinaryConfigured}>Cambiar foto</Button>
          </Upload>
          {user.avatarUrl ? <Button danger icon={<DeleteOutlined />} loading={removing} onClick={() => Modal.confirm({ title: "¿Quitar la foto de perfil?", okText: "Quitar", cancelText: "Cancelar", okButtonProps: { danger: true }, onOk: () => onRemove() })}>Quitar foto</Button> : null}
        </Space>
        <Typography.Text type="secondary">{cloudinaryConfigured ? "JPEG, PNG o WebP · máximo 5 MB. Podrás mover y recortar la imagen antes de guardarla." : "Cloudinary no está configurado; no se pueden subir fotos."}</Typography.Text>
      </Space>
    </div>
    {cropSelection ? <AvatarCropModal file={cropSelection.file} sourceUrl={cropSelection.sourceUrl} open saving={uploading} onCancel={() => { if (!uploading) setCropSelection(undefined); }} onConfirm={async (file) => { await onUpload(file); setCropSelection(undefined); }} /> : null}
  </>;
}

export function UsersWorkspace({ currentUserId, canCreate, canUpdate, canDeactivate, canResetPassword, cloudinaryConfigured }: { currentUserId: string; canCreate: boolean; canUpdate: boolean; canDeactivate: boolean; canResetPassword: boolean; cloudinaryConfigured: boolean }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<User["status"] | "ALL">("ACTIVE");
  const [roleFilter, setRoleFilter] = useState<string>();
  const [editing, setEditing] = useState<User>();
  const [resetting, setResetting] = useState<User>();
  const [form] = Form.useForm<UserForm>();
  const [resetForm] = Form.useForm<ResetPasswordForm>();
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<{ items: User[]; roles: Role[] }>("/api/v1/users") });
  const filteredUsers = (users.data?.items ?? []).filter((user) => matchesSearch(search, user.username, user.name, user.userRoles.map((entry) => entry.role.name).join(" ")) && (statusFilter === "ALL" || user.status === statusFilter) && (!roleFilter || user.userRoles.some(({ role }) => role.id === roleFilter)));
  const create = useMutation({
    mutationFn: (values: UserForm) => api("/api/v1/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) }),
    onSuccess: async () => {
      toast.success("Usuario creado. Deberá cambiar su contraseña al ingresar.");
      setOpen(false);
      form.resetFields();
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (error) => toast.error(error.message),
  });
  const changeStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: User["status"] }) => api(`/api/v1/users/${id}/status`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) }),
    onSuccess: async (_, variables) => {
      toast.success(variables.status === "ACTIVE" ? "Usuario activado." : "Usuario desactivado y sesiones cerradas.");
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (error) => toast.error(error.message),
  });
  const update = useMutation({ mutationFn: (values: UserForm) => api(`/api/v1/users/${editing?.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(values) }), onSuccess: async () => { toast.success("Usuario actualizado."); setOpen(false); setEditing(undefined); form.resetFields(); await queryClient.invalidateQueries({ queryKey: ["users"] }); }, onError: (error) => toast.error(error.message) });
  const resetPassword = useMutation({ mutationFn: (values: ResetPasswordForm) => api(`/api/v1/users/${resetting?.id}/reset-password`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) }), onSuccess: async () => { toast.success("Contraseña restablecida. El usuario deberá cambiarla al ingresar."); setResetting(undefined); resetForm.resetFields(); await queryClient.invalidateQueries({ queryKey: ["users"] }); }, onError: (error) => toast.error(error.message) });
  const uploadAvatar = useMutation({ mutationFn: ({ id, file }: { id: string; file: File }) => { const form = new FormData(); form.append("file", file); return api(`/api/v1/users/${id}/avatar`, { method: "POST", body: form }); }, onSuccess: async (_, variables) => { toast.success("Foto de perfil actualizada."); await queryClient.invalidateQueries({ queryKey: ["users"] }); if (variables.id === currentUserId) router.refresh(); }, onError: (error) => toast.error(error.message) });
  const removeAvatar = useMutation({ mutationFn: (id: string) => api(`/api/v1/users/${id}/avatar`, { method: "DELETE" }), onSuccess: async (_, id) => { toast.success("Foto eliminada."); await queryClient.invalidateQueries({ queryKey: ["users"] }); if (id === currentUserId) router.refresh(); }, onError: (error) => toast.error(error.message) });
  const editingUser = users.data?.items.find((user) => user.id === editing?.id) ?? editing;
  const hasUserFilters = Boolean(search.trim() || roleFilter || statusFilter !== "ACTIVE");

  const columns: ColumnsType<User> = [
    { title: "Usuario", width: 280, render: (_, row) => <Space align="center"><Avatar src={row.avatarUrl ?? undefined} style={{ background: "var(--brand)", flexShrink: 0 }}>{initialsOf(row.name)}</Avatar><span><strong>{row.name}</strong><br /><Typography.Text type="secondary">@{row.username}</Typography.Text></span></Space> },
    { title: "Roles", width: 230, render: (_, row) => <Space size={[4, 4]} wrap>{row.userRoles.map(({ role }) => <Tag color={role.code === "SUPERADMIN" ? "purple" : role.code === "ADMIN" ? "blue" : "default"} key={role.id}>{role.name}</Tag>)}</Space> },
    { title: "Contraseña", width: 170, render: (_, row) => row.mustChangePassword ? <Tag color="gold">Cambio pendiente</Tag> : <Tag color="green">Actualizada</Tag> },
    { title: "Creado", dataIndex: "createdAt", width: 120, render: (value) => dayjs(value).format("DD/MM/YYYY") },
    { title: "Estado", dataIndex: "status", width: 100, render: (value) => value === "ACTIVE" ? <Tag color="green">Activo</Tag> : <Tag>Inactivo</Tag> },
    { title: "Acciones", fixed: "right", width: 120, render: (_, row) => <Space wrap>{canUpdate ? <TableAction label="Editar" icon={<EditOutlined />} onClick={() => { setEditing(row); form.setFieldsValue({ username: row.username, name: row.name, roleIds: row.userRoles.map(({ role }) => role.id) }); setOpen(true); }} /> : null}{canResetPassword && row.id !== currentUserId ? <TableAction label="Restablecer" icon={<KeyOutlined />} onClick={() => { resetForm.resetFields(); setResetting(row); }} /> : null}{canDeactivate ? <TableAction label={row.status === "ACTIVE" ? "Desactivar" : "Activar"} icon={row.status === "ACTIVE" ? <StopOutlined /> : <CheckCircleOutlined />} danger={row.status === "ACTIVE"} loading={changeStatus.isPending} onClick={() => { const nextStatus = row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"; Modal.confirm({ title: `${nextStatus === "ACTIVE" ? "¿Activar" : "¿Desactivar"} a ${row.name}?`, content: nextStatus === "INACTIVE" ? "Se cerrarán inmediatamente todas sus sesiones activas." : "La cuenta podrá volver a iniciar sesión.", okText: nextStatus === "ACTIVE" ? "Activar" : "Desactivar", okButtonProps: { danger: nextStatus === "INACTIVE" }, onOk: () => changeStatus.mutateAsync({ id: row.id, status: nextStatus }) }); }} /> : null}</Space> },
  ];

  return <>
    <div className="page-heading"><ModuleHeadingIntro title="Usuarios" eyebrow="Seguridad" description="Administra cuentas y roles. Las cuentas nuevas deben cambiar su contraseña en el primer ingreso y usar al menos 6 caracteres." /><Space wrap className="module-actions"><TableSearch value={search} onChange={setSearch} placeholder="Buscar nombre, usuario o rol" /><AdvancedFiltersDrawer open={filtersOpen} onOpenChange={setFiltersOpen} activeCount={(statusFilter !== "ACTIVE" ? 1 : 0) + (roleFilter ? 1 : 0)} onClear={() => { setStatusFilter("ALL"); setRoleFilter(undefined); }}><AdvancedFilterField label="Estado del registro"><Select value={statusFilter} onChange={setStatusFilter} options={[{ value: "ACTIVE", label: "Activos" }, { value: "INACTIVE", label: "Inactivos" }, { value: "ALL", label: "Todos" }]} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Rol"><Select allowClear showSearch optionFilterProp="label" placeholder="Todos los roles" value={roleFilter} onChange={setRoleFilter} options={users.data?.roles.map((role) => ({ value: role.id, label: `${role.code} · ${role.name}` }))} style={{ width: "100%" }} /></AdvancedFilterField></AdvancedFiltersDrawer><Tooltip title="Actualizar"><Button icon={<ReloadOutlined />} aria-label="Actualizar" onClick={() => users.refetch()} /></Tooltip></Space></div>
    <Card className="section-card" title="Usuarios registrados" extra={canCreate ? <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(undefined); form.resetFields(); setOpen(true); }}>Nuevo usuario</Button> : null}>{users.error ? <Alert type="error" showIcon message={users.error.message} style={{ marginBottom: 16 }} /> : null}<Table rowKey="id" size="middle" loading={users.isLoading} columns={columns} dataSource={filteredUsers} scroll={{ x: 1240 }} pagination={{ pageSize: 8, pageSizeOptions: [8, 16, 32], showTotal: (total) => `${total} registros` }} locale={{ emptyText: <Empty description={hasUserFilters ? "No hay usuarios que coincidan con los filtros" : "Aún no hay usuarios registrados"} /> }} /></Card>
    <Modal className="compact-form-modal" title={editing ? "Editar usuario" : "Nuevo usuario"} open={open} onCancel={() => { setOpen(false); setEditing(undefined); }} onOk={() => form.submit()} okText={editing ? "Guardar cambios" : "Crear usuario"} cancelText="Cancelar" confirmLoading={create.isPending || update.isPending} width={720} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={(values) => editing ? update.mutate(values) : create.mutate(values)}>
        {editingUser ? <UserAvatarField user={editingUser} cloudinaryConfigured={cloudinaryConfigured} uploading={uploadAvatar.isPending} removing={removeAvatar.isPending} onUpload={(file) => uploadAvatar.mutateAsync({ id: editingUser.id, file })} onRemove={() => removeAvatar.mutateAsync(editingUser.id)} /> : null}
        <div className="modal-form-grid modal-form-grid-2"><Form.Item name="name" label="Nombre completo" rules={[{ required: true, message: "Ingresa el nombre." }]}><Input /></Form.Item><Form.Item name="username" label="Usuario" rules={[{ required: true, message: "Ingresa el usuario." }, { min: 3 }, { pattern: /^[a-zA-Z0-9._-]+$/, message: "Usa letras, números, punto, guion o guion bajo." }]}><Input autoComplete="off" /></Form.Item>{!editing ? <Form.Item name="password" label="Contraseña temporal" rules={[{ required: true, message: "Ingresa la contraseña." }, { min: 6, message: "Debe tener al menos 6 caracteres." }]}><Input.Password autoComplete="new-password" /></Form.Item> : null}<Form.Item className={!editing ? undefined : "form-span-all"} name="roleIds" label="Roles" rules={[{ required: true, message: "Selecciona al menos un rol." }]}><Select mode="multiple" placeholder="Selecciona uno o más roles" options={users.data?.roles.map((role) => ({ value: role.id, label: `${role.code} · ${role.name}` }))} /></Form.Item></div>
        {!editing ? <Alert type="warning" showIcon message="El usuario deberá establecer una nueva contraseña después de su primer inicio de sesión." /> : null}
      </Form>
    </Modal>
    <Modal className="compact-form-modal" width={560} title={`Restablecer contraseña · ${resetting?.name ?? "Usuario"}`} open={Boolean(resetting)} onCancel={() => { setResetting(undefined); resetForm.resetFields(); }} onOk={() => resetForm.submit()} okText="Restablecer contraseña" cancelText="Cancelar" okButtonProps={{ danger: true }} confirmLoading={resetPassword.isPending} destroyOnHidden>
      <Alert type="warning" showIcon message="Se cerrarán todas las sesiones de este usuario y deberá cambiar la contraseña temporal en su próximo ingreso." style={{ marginBottom: 16 }} />
      <Form form={resetForm} layout="vertical" onFinish={(values) => resetPassword.mutate(values)}>
        <Form.Item name="temporaryPassword" label="Contraseña temporal" rules={[{ required: true, message: "Ingresa una contraseña temporal." }, { min: 6, message: "Debe tener al menos 6 caracteres." }]}><Input.Password autoComplete="new-password" /></Form.Item>
        <Form.Item name="confirmPassword" label="Confirmar contraseña temporal" dependencies={["temporaryPassword"]} rules={[{ required: true, message: "Confirma la contraseña temporal." }, ({ getFieldValue }) => ({ validator(_, value) { return !value || getFieldValue("temporaryPassword") === value ? Promise.resolve() : Promise.reject(new Error("Las contraseñas no coinciden.")); } })]}><Input.Password autoComplete="new-password" /></Form.Item>
      </Form>
    </Modal>
  </>;
}
