import React, { useState } from 'react';
import { Check, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { slugifyCategoryId } from '../../utils/security';
import type { CatalogCategoryItem, CatalogProject } from '../../types';

interface CategoryManagerPanelProps {
  categories: CatalogCategoryItem[];
  projects: CatalogProject[];
  onSaveCategories: (next: CatalogCategoryItem[]) => Promise<void>;
}

export const CategoryManagerPanel: React.FC<CategoryManagerPanelProps> = ({
  categories,
  projects,
  onSaveCategories,
}) => {
  const [newLabel, setNewLabel] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const countProjects = (categoryId: string) =>
    projects.filter((p) => p.category === categoryId).length;

  const handleAddCategory = async () => {
    const label = newLabel.trim();
    if (!label) {
      toast.error('Escribe el nombre de la nueva categoría.');
      return;
    }
    const id = slugifyCategoryId(label);
    if (!id || id === 'all') {
      toast.error('Usa un nombre con letras o números válidos.');
      return;
    }
    if (categories.some((c) => c.id === id)) {
      toast.error('Ya existe una categoría con ese identificador.');
      return;
    }

    setIsBusy(true);
    try {
      await onSaveCategories([...categories, { id, label }]);
      setNewLabel('');
      toast.success(`Categoría "${label}" agregada y sincronizada.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo agregar la categoría.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRenameCategory = async (categoryId: string) => {
    const label = editingLabel.trim();
    if (!label) {
      toast.error('El nombre no puede estar vacío.');
      return;
    }
    setIsBusy(true);
    try {
      const next = categories.map((c) => (c.id === categoryId ? { ...c, label } : c));
      await onSaveCategories(next);
      setEditingId(null);
      setEditingLabel('');
      toast.success('Categoría actualizada.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo actualizar la categoría.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteCategory = async (cat: CatalogCategoryItem) => {
    const usedCount = countProjects(cat.id);
    if (usedCount > 0) {
      toast.error(
        `No puedes eliminar "${cat.label}" porque tiene ${usedCount} trabajo(s) asignado(s).`
      );
      return;
    }
    if (categories.length <= 1) {
      toast.error('El catálogo debe mantener al menos una categoría.');
      return;
    }

    setIsBusy(true);
    try {
      await onSaveCategories(categories.filter((c) => c.id !== cat.id));
      toast.success(`Categoría "${cat.label}" eliminada.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar la categoría.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-[#5bb5b9]/25 bg-[#0b0e13]/95 p-4 sm:p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h4 className="flex items-center gap-2 font-display text-sm font-bold text-white">
            <Tag className="h-4 w-4 text-[#5bb5b9]" />
            Categorías del Catálogo
          </h4>
          <p className="mt-0.5 text-xs text-slate-400">
            Crea, renombra o elimina categorías en tiempo real. Se reflejan de inmediato en los filtros de tus clientes.
          </p>
        </div>
        <span className="w-fit rounded-md border border-[#5bb5b9]/30 bg-[#5bb5b9]/10 px-2 py-0.5 font-mono-tech text-[11px] text-[#5bb5b9]">
          {categories.length} activas
        </span>
      </div>

      {/* Add new category form */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={newLabel}
          maxLength={64}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleAddCategory();
            }
          }}
          placeholder="Nueva categoría (ej. Tubería & Piping, Moldes, Simulación FEA)..."
          className="cadco-input min-h-[40px] flex-1 px-3 py-2 text-xs"
        />
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleAddCategory()}
          className="cadco-btn-primary min-h-[40px] shrink-0 px-4 py-2 text-xs disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Crear Categoría
        </button>
      </div>

      {/* Categories list */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((cat) => {
          const usedCount = countProjects(cat.id);
          const isEditing = editingId === cat.id;

          return (
            <div
              key={cat.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#050608] px-3 py-2.5"
            >
              {isEditing ? (
                <div className="flex flex-1 items-center gap-1.5">
                  <input
                    type="text"
                    value={editingLabel}
                    maxLength={64}
                    autoFocus
                    onChange={(e) => setEditingLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleRenameCategory(cat.id);
                      } else if (e.key === 'Escape') {
                        setEditingId(null);
                      }
                    }}
                    className="cadco-input min-h-[32px] min-w-0 flex-1 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    aria-label="Guardar nombre"
                    onClick={() => void handleRenameCategory(cat.id)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#5bb5b9] text-slate-950 transition hover:bg-[#4ea5a9]"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Cancelar edición"
                    onClick={() => setEditingId(null)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-100">{cat.label}</p>
                    <p className="truncate font-mono-tech text-[10px] text-slate-500">
                      {cat.id} · {usedCount} {usedCount === 1 ? 'trabajo' : 'trabajos'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Renombrar ${cat.label}`}
                      onClick={() => {
                        setEditingId(cat.id);
                        setEditingLabel(cat.label);
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-400 transition hover:border-[#5bb5b9]/50 hover:text-[#5bb5b9]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || usedCount > 0}
                      title={
                        usedCount > 0
                          ? `En uso por ${usedCount} trabajo(s)`
                          : `Eliminar ${cat.label}`
                      }
                      aria-label={`Eliminar ${cat.label}`}
                      onClick={() => void handleDeleteCategory(cat)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/20 text-rose-300 transition hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
