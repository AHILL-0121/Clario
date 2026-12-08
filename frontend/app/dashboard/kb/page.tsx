"use client"
import { useEffect, useState } from "react"
import useSWR from "swr"
import { Check, Loader2, Plus, Search, Trash2 } from "lucide-react"
import { api } from "@/lib/api"
import { errorMessage, toast } from "@/hooks/useToast"
import { cn, formatDate } from "@/lib/utils"
import { Button, Card, EmptyState, ErrorBanner, Input, PageHeader, Textarea } from "@/components/app/ui"

interface KBEntry {
  id: string
  title: string
  content: string
  source_type?: string
  created_at: string
  updated_at?: string
}

const NEW = "new"

/** Two-pane editor (plan/sampleUI.html): article list on the left, the selected article on the right. */
export default function KBPage() {
  const { data: entries, isLoading, error, mutate } = useSWR("kb", () => api.get<KBEntry[]>("/api/tenant-admin/kb").then((r) => r.data))

  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState({ title: "", content: "" })
  const [filter, setFilter] = useState("")
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState("")
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const current = selected && selected !== NEW ? entries?.find((e) => e.id === selected) : undefined
  const dirty = selected === NEW ? !!(draft.title.trim() || draft.content.trim()) : !!current && (draft.title !== current.title || draft.content !== current.content)

  // Open the newest article once the list arrives.
  useEffect(() => {
    if (selected === null && entries?.length) open(entries[0].id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, selected])

  function open(id: string) {
    if (dirty && !window.confirm("Discard unsaved changes to this article?")) return
    const e = entries?.find((x) => x.id === id)
    setSelected(id)
    setDraft(e ? { title: e.title, content: e.content } : { title: "", content: "" })
    setFormError("")
    setConfirmDelete(false)
  }

  const handleSave = async (ev: React.FormEvent) => {
    ev.preventDefault()
    const title = draft.title.trim()
    const content = draft.content.trim()
    if (!title || !content) {
      setFormError("Add a title and the article text.")
      return
    }
    setSaving(true)
    setFormError("")
    try {
      if (selected === NEW) {
        const res = await api.post<KBEntry>("/api/tenant-admin/kb", { title, content })
        await mutate((prev) => [res.data, ...(prev ?? [])], { revalidate: false })
        setSelected(res.data.id)
        setDraft({ title: res.data.title, content: res.data.content })
      } else if (current) {
        const res = await api.put<KBEntry>(`/api/tenant-admin/kb/${current.id}`, { title, content })
        await mutate((prev) => (prev ?? []).map((e) => (e.id === res.data.id ? res.data : e)), { revalidate: false })
        setDraft({ title: res.data.title, content: res.data.content })
      }
      toast({ title: "Article saved", description: "Re-indexed. Clario uses it for new drafts." })
    } catch (err) {
      setFormError(errorMessage(err, "Couldn't save this article."))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!current) return
    setDeleting(true)
    try {
      await api.delete(`/api/tenant-admin/kb/${current.id}`)
      const rest = (entries ?? []).filter((e) => e.id !== current.id)
      await mutate(rest, { revalidate: false })
      toast({ title: "Article deleted", description: current.title })
      setSelected(rest[0]?.id ?? null)
      setDraft(rest[0] ? { title: rest[0].title, content: rest[0].content } : { title: "", content: "" })
    } catch (err) {
      toast({ title: "Couldn't delete article", description: errorMessage(err), variant: "destructive" })
    } finally {
      setDeleting(false)
      setConfirmDelete(false)
    }
  }

  const startNew = () => {
    if (dirty && !window.confirm("Discard unsaved changes to this article?")) return
    setSelected(NEW)
    setDraft({ title: "", content: "" })
    setFormError("")
    setConfirmDelete(false)
  }

  const needle = filter.trim().toLowerCase()
  const visible = (entries ?? []).filter((e) => !needle || `${e.title} ${e.content}`.toLowerCase().includes(needle))
  const editing = selected === NEW || !!current

  return (
    <div>
      <PageHeader
        title="Knowledge Base"
        description="Clario only drafts answers it can ground in these articles. Write them the way you'd brief a new teammate: policies, timelines, exceptions."
        actions={
          <Button variant="primary" onClick={startNew}>
            <Plus className="h-3.5 w-3.5" /> New article
          </Button>
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorBanner onRetry={() => mutate()}>{errorMessage(error, "Couldn't load the knowledge base.")}</ErrorBanner>
        </div>
      )}

      {entries?.length === 0 && selected !== NEW ? (
        <Card>
          <EmptyState
            title="No articles yet"
            action={
              <Button onClick={startNew}>
                <Plus className="h-3.5 w-3.5" /> Add your first article
              </Button>
            }
          >
            Without articles, Clario only drafts from the conversation itself.
          </EmptyState>
        </Card>
      ) : (
        <Card className="grid min-h-[520px] grid-cols-[300px_minmax(0,1fr)] overflow-hidden max-md:grid-cols-1">
          <div className="flex min-w-0 flex-col border-r border-line max-md:max-h-[260px] max-md:border-b max-md:border-r-0">
            <label className="m-2.5 flex h-[30px] items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-ink-3 focus-within:border-ink-3">
              <Search className="h-3.5 w-3.5 flex-none" />
              <span className="sr-only">Filter articles</span>
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter"
                className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
              />
            </label>
            <ul className="flex-1 overflow-y-auto px-1.5 pb-2">
              {selected === NEW && (
                <li>
                  <span className="block rounded-lg border border-line bg-canvas px-2.5 py-2">
                    <span className="block truncate font-medium">{draft.title.trim() || "Untitled article"}</span>
                    <span className="text-xs text-ink-3">Not saved yet</span>
                  </span>
                </li>
              )}
              {isLoading &&
                Array.from({ length: 4 }).map((_, i) => (
                  <li key={i} className="space-y-1.5 px-2.5 py-2.5">
                    <div className="skeleton h-3 w-2/3" />
                    <div className="skeleton h-2.5 w-1/3" />
                  </li>
                ))}
              {entries && entries.length > 0 && visible.length === 0 && <li className="px-3 py-8 text-center text-ink-3">No matches. Try another word.</li>}
              {visible.map((e) => (
                <li key={e.id}>
                  <button
                    onClick={() => open(e.id)}
                    aria-current={selected === e.id}
                    className={cn(
                      "block w-full rounded-lg border border-transparent px-2.5 py-2 text-left hover:bg-hover",
                      selected === e.id && "border-line bg-canvas hover:bg-canvas"
                    )}
                  >
                    <span className="block truncate font-medium">{e.title}</span>
                    <span className="text-xs text-ink-3">Updated {formatDate(e.updated_at || e.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {editing ? (
            <form onSubmit={handleSave} className="flex min-w-0 flex-col gap-3.5 px-5 py-4">
              <label className="sr-only" htmlFor="kb-title">
                Title
              </label>
              <Input
                id="kb-title"
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder="A question customers ask, or the policy name"
                className="h-[38px] text-[17px] font-semibold"
                autoFocus={selected === NEW}
              />
              <label className="sr-only" htmlFor="kb-body">
                Article
              </label>
              <Textarea
                id="kb-body"
                value={draft.content}
                onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
                placeholder="Write the answer the way you'd explain it to a new agent…"
                className="min-h-[300px] flex-1 resize-y"
              />
              {formError && (
                <p className="rounded-lg bg-crit-soft px-3 py-2 text-[13px] text-crit" role="alert">
                  {formError}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" variant="primary" disabled={saving || !dirty}>
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  Save article
                </Button>
                <span className="text-xs text-ink-3">{dirty ? "Unsaved changes" : "Re-indexed for AI search on save"}</span>
                <span className="flex-1" />
                {current &&
                  (confirmDelete ? (
                    <span className="flex items-center gap-1">
                      <Button type="button" size="sm" variant="danger" onClick={handleDelete} disabled={deleting}>
                        {deleting && <Loader2 className="h-3 w-3 animate-spin" />}
                        Delete article
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                        Keep
                      </Button>
                    </span>
                  ) : (
                    <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  ))}
              </div>
            </form>
          ) : (
            <EmptyState title="Select an article">Or create a new one.</EmptyState>
          )}
        </Card>
      )}
    </div>
  )
}
