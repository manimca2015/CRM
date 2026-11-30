"use client"

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
import {
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  CheckSquare,
  CircleDollarSign,
  Clock3,
  Command,
  LayoutDashboard,
  Menu,
  Plus,
  Search,
  Settings2,
  Target,
  UsersRound,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"

type Contact = {
  id: string
  name: string
  title: string
  company: string
  email: string
  status: string
  initials: string
}

const initialContacts: Contact[] = [
  {
    id: "c-1",
    name: "Nia Okafor",
    title: "VP of Operations",
    company: "Riverside Labs",
    email: "nia@riversidelabs.co",
    status: "Qualified",
    initials: "NO",
  },
  {
    id: "c-2",
    name: "Elliot Park",
    title: "Founder",
    company: "Fieldnote",
    email: "elliot@fieldnote.io",
    status: "New lead",
    initials: "EP",
  },
  {
    id: "c-3",
    name: "Sofia Alvarez",
    title: "Director of Sales",
    company: "Juniper Works",
    email: "sofia@juniperworks.com",
    status: "In progress",
    initials: "SA",
  },
  {
    id: "c-4",
    name: "Marcus Bell",
    title: "COO",
    company: "Common Ground",
    email: "marcus@commonground.co",
    status: "Qualified",
    initials: "MB",
  },
]

const stages = [
  {
    name: "New",
    amount: "$42,800",
    deals: [
      { name: "Annual support plan", company: "Riverside Labs", value: "$18,000" },
      { name: "Platform evaluation", company: "Lumen Health", value: "$24,800" },
    ],
  },
  {
    name: "Qualified",
    amount: "$86,400",
    deals: [
      { name: "Regional rollout", company: "Juniper Works", value: "$52,000" },
      { name: "Team workspace", company: "Fieldnote", value: "$34,400" },
    ],
  },
  {
    name: "Proposal",
    amount: "$118,500",
    deals: [
      { name: "Operations suite", company: "Common Ground", value: "$76,500" },
      { name: "Customer migration", company: "Northline", value: "$42,000" },
    ],
  },
  {
    name: "Negotiation",
    amount: "$37,200",
    deals: [
      { name: "Partner expansion", company: "Riverside Labs", value: "$37,200" },
    ],
  },
]

type Task = {
  id: string
  title: string
  company: string
  time: string
  done?: boolean
}

const initialTasks: Task[] = [
  { id: "t-1", title: "Send revised proposal", company: "Juniper Works", time: "Today, 11:30 AM" },
  { id: "t-2", title: "Follow up on product review", company: "Fieldnote", time: "Today, 2:00 PM" },
  { id: "t-3", title: "Prepare renewal summary", company: "Riverside Labs", time: "Tomorrow, 9:00 AM" },
]

const companies = [
  { name: "Riverside Labs", domain: "riversidelabs.co", opportunities: 2, value: "$55,200" },
  { name: "Juniper Works", domain: "juniperworks.com", opportunities: 1, value: "$52,000" },
  { name: "Fieldnote", domain: "fieldnote.io", opportunities: 1, value: "$34,400" },
  { name: "Common Ground", domain: "commonground.co", opportunities: 1, value: "$76,500" },
]

const navigation = [
  { label: "Overview", href: "#overview", icon: LayoutDashboard },
  { label: "Contacts", href: "#contacts", icon: UsersRound },
  { label: "Companies", href: "#companies", icon: Building2 },
  { label: "Pipeline", href: "#pipeline", icon: BriefcaseBusiness },
  { label: "Tasks", href: "#tasks", icon: CheckSquare },
]

function initialsFromName(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
}

export function CrmDashboard() {
  const [contacts, setContacts] = useState(initialContacts)
  const [tasks, setTasks] = useState(initialTasks)
  const [search, setSearch] = useState("")
  const [isContactDialogOpen, setIsContactDialogOpen] = useState(false)
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false)
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const filteredContacts = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return contacts

    return contacts.filter((contact) =>
      [contact.name, contact.company, contact.email, contact.status]
        .join(" ")
        .toLowerCase()
        .includes(query)
    )
  }, [contacts, search])

  useEffect(() => {
    function handleSearchShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }

    window.addEventListener("keydown", handleSearchShortcut)
    return () => window.removeEventListener("keydown", handleSearchShortcut)
  }, [])

  function addContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const firstName = String(formData.get("firstName") ?? "").trim()
    const lastName = String(formData.get("lastName") ?? "").trim()
    const email = String(formData.get("email") ?? "").trim()
    const company = String(formData.get("company") ?? "").trim()
    const name = `${firstName} ${lastName}`.trim()

    setContacts((current) => [
      {
        id: `c-${Date.now()}`,
        name,
        title: "New contact",
        company: company || "No company",
        email,
        status: "New lead",
        initials: initialsFromName(name),
      },
      ...current,
    ])
    setIsContactDialogOpen(false)
    event.currentTarget.reset()
  }

  function toggleTask(taskId: string) {
    setTasks((current) =>
      current.map((task) =>
        task.id === taskId ? { ...task, done: !("done" in task && task.done) } : task
      )
    )
  }

  function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const title = String(formData.get("title") ?? "").trim()
    const company = String(formData.get("company") ?? "").trim()

    setTasks((current) => [
      ...current,
      {
        id: `t-${Date.now()}`,
        title,
        company: company || "No company",
        time: "Scheduled by you",
      },
    ])
    setIsTaskFormOpen(false)
    event.currentTarget.reset()
  }

  return (
    <div className="min-h-dvh bg-[#f7f8fa] text-slate-950">
      {isMobileNavOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-slate-950/30 lg:hidden"
          onClick={() => setIsMobileNavOpen(false)}
          type="button"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[256px] flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:translate-x-0 ${
          isMobileNavOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-[72px] items-center justify-between border-b border-slate-100 px-5">
          <a className="flex items-center gap-3" href="#overview" onClick={() => setIsMobileNavOpen(false)}>
            <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <Command aria-hidden="true" size={19} strokeWidth={2.2} />
            </span>
            <span>
              <span className="block text-[15px] font-semibold tracking-tight">CRM</span>
              <span className="block text-[11px] text-slate-500">Sales workspace</span>
            </span>
          </a>
          <button
            aria-label="Close navigation"
            className="flex size-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
            onClick={() => setIsMobileNavOpen(false)}
            type="button"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </div>

        <div className="px-3 pt-5">
          <div className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-slate-200 px-3 text-left">
            <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-50 text-xs font-semibold text-emerald-800">
              DW
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">Demo workspace</span>
              <span className="block text-[11px] text-slate-500">Preview environment</span>
            </span>
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 pt-6">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Workspace
          </p>
          {navigation.map(({ label, href, icon: Icon }, index) => (
            <a
              key={label}
              aria-current={index === 0 ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors ${
                index === 0
                  ? "bg-emerald-50 text-emerald-800"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-950"
              }`}
              href={href}
              onClick={() => setIsMobileNavOpen(false)}
            >
              <Icon aria-hidden="true" size={17} strokeWidth={1.8} />
              {label}
              {label === "Tasks" && (
                <span className="ml-auto rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                  {tasks.filter((task) => !("done" in task && task.done)).length}
                </span>
              )}
            </a>
          ))}
          <a
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-950"
            href="#activity"
            onClick={() => setIsMobileNavOpen(false)}
          >
            <Clock3 aria-hidden="true" size={17} strokeWidth={1.8} />
            Activity
          </a>
        </nav>

        <div className="border-t border-slate-100 p-3">
          <a
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-[13px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-950"
            href="#settings"
          >
            <Settings2 aria-hidden="true" size={17} strokeWidth={1.8} />
            Settings
          </a>
          <div className="mt-2 flex items-center gap-3 rounded-lg px-3 py-3">
            <span className="flex size-9 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
              JD
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-semibold">Jordan Davis</span>
              <span className="block truncate text-[11px] text-slate-500">Workspace owner</span>
            </span>
          </div>
        </div>
      </aside>

      <div className="min-h-dvh lg:pl-[256px]">
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <button
              aria-label="Open navigation"
              className="flex size-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setIsMobileNavOpen(true)}
              type="button"
            >
              <Menu aria-hidden="true" size={20} />
            </button>
            <div className="relative hidden w-[min(34vw,360px)] sm:block">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={16}
              />
              <label className="sr-only" htmlFor="contact-search">
                Search contacts
              </label>
              <input
              ref={searchInputRef}
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-16 text-[13px] outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/10"
                id="contact-search"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search contacts"
                type="search"
                value={search}
              />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500">
                Ctrl K
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 sm:inline-flex">
              Preview data
            </span>
            <a
              aria-label="Recent activity"
              className="flex size-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              href="#activity"
            >
              <Bell aria-hidden="true" size={18} />
            </a>
            <Button
              className="h-10 gap-2 rounded-lg bg-emerald-700 px-3.5 text-xs text-white hover:bg-emerald-800 sm:px-4 sm:text-[13px]"
              onClick={() => setIsContactDialogOpen(true)}
            >
              <Plus aria-hidden="true" size={16} />
              <span className="hidden sm:inline">Add contact</span>
              <span className="sm:hidden">Add</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9">
          <section id="overview">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="mb-2 text-[13px] text-slate-500">Your workspace at a glance</p>
                <h1 className="text-[26px] font-semibold tracking-[-0.04em] text-slate-950 sm:text-[30px]">
                  Sales overview
                </h1>
                <p className="mt-1.5 text-[13px] text-slate-500">
                  A clear view of your pipeline and what needs attention.
                </p>
              </div>
              <div
                aria-label="Reporting period: last 30 days"
                className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700"
              >
                <CalendarDays aria-hidden="true" size={16} />
                Last 30 days
              </div>
            </div>

            <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Metric
                icon={<CircleDollarSign aria-hidden="true" size={17} />}
                label="Open pipeline"
                value="$284,900"
                change="+8.4%"
                trend="up"
              />
              <Metric
                icon={<Target aria-hidden="true" size={17} />}
                label="Revenue won"
                value="$68,250"
                change="+12.1%"
                trend="up"
              />
              <Metric
                icon={<UsersRound aria-hidden="true" size={17} />}
                label="New contacts"
                value={String(contacts.length)}
                change="This month"
                trend="neutral"
              />
              <Metric
                icon={<CheckSquare aria-hidden="true" size={17} />}
                label="Tasks due"
                value={String(tasks.filter((task) => !("done" in task && task.done)).length)}
                change="2 overdue"
                trend="down"
              />
            </div>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.9fr)]">
              <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                <div className="mb-6 flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-[15px] font-semibold tracking-tight">Pipeline health</h2>
                    <p className="mt-1 text-xs text-slate-500">Open opportunities by stage</p>
                  </div>
                  <a className="text-xs font-medium text-emerald-800 hover:text-emerald-900" href="#pipeline">
                    View pipeline
                  </a>
                </div>
                <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
                  {stages.map((stage, index) => (
                    <div key={stage.name}>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="truncate text-xs text-slate-500">{stage.name}</span>
                        <span className="text-[10px] text-slate-400">{stage.deals.length}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-700"
                          style={{ width: `${[36, 68, 86, 45][index]}%` }}
                        />
                      </div>
                      <p className="mt-2 text-sm font-semibold tracking-tight">{stage.amount}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-7 flex h-[130px] items-end gap-2 border-b border-slate-100 pb-2 sm:gap-3">
                  {[48, 62, 54, 72, 65, 83, 70, 91, 77, 95, 82, 100].map((height, index) => (
                    <div className="flex h-full flex-1 items-end" key={`${height}-${index}`}>
                      <div
                        aria-label={`Pipeline activity sample ${index + 1}`}
                        className={`w-full rounded-t-[3px] ${
                          index > 8 ? "bg-emerald-700" : "bg-emerald-100"
                        }`}
                        style={{ height: `${height}%` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-[10px] text-slate-400">
                  <span>Nov 1</span>
                  <span>Nov 8</span>
                  <span>Nov 15</span>
                  <span>Nov 22</span>
                  <span>Today</span>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                <div className="mb-5 flex items-start justify-between">
                  <div>
                    <h2 className="text-[15px] font-semibold tracking-tight">Next steps</h2>
                    <p className="mt-1 text-xs text-slate-500">Keep active opportunities moving</p>
                  </div>
                  <a className="text-xs font-medium text-emerald-800 hover:text-emerald-900" href="#tasks">
                    All tasks
                  </a>
                </div>
                <div className="space-y-1" id="tasks">
                  {tasks.map((task) => {
                    const isDone = "done" in task && task.done
                    return (
                      <div
                        className="flex items-start gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-slate-50"
                        key={task.id}
                      >
                        <button
                          aria-label={`${isDone ? "Reopen" : "Complete"} ${task.title}`}
                          aria-pressed={Boolean(isDone)}
                          className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition ${
                            isDone
                              ? "border-emerald-700 bg-emerald-700 text-white"
                              : "border-slate-300 text-transparent hover:border-emerald-700"
                          }`}
                          onClick={() => toggleTask(task.id)}
                          type="button"
                        >
                          <Check aria-hidden="true" size={13} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className={`truncate text-[12px] font-medium ${isDone ? "text-slate-400 line-through" : "text-slate-800"}`}>
                            {task.title}
                          </p>
                          <p className="mt-1 truncate text-[11px] text-slate-500">
                            {task.company} <span className="px-1 text-slate-300">/</span> {task.time}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
                {isTaskFormOpen ? (
                  <form className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3" onSubmit={addTask}>
                    <Field label="Task" name="title" required />
                    <Field label="Company" name="company" />
                    <div className="flex justify-end gap-2">
                      <Button
                        className="h-9 rounded-lg border-slate-200 bg-white px-3 text-xs text-slate-700 shadow-none"
                        onClick={() => setIsTaskFormOpen(false)}
                        type="button"
                        variant="outline"
                      >
                        Cancel
                      </Button>
                      <Button className="h-9 rounded-lg bg-emerald-700 px-3 text-xs text-white hover:bg-emerald-800" type="submit">
                        Save task
                      </Button>
                    </div>
                  </form>
                ) : (
                  <button
                    className="mt-4 flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 text-xs font-medium text-slate-600 transition hover:border-emerald-600 hover:text-emerald-800"
                    onClick={() => setIsTaskFormOpen(true)}
                    type="button"
                  >
                    <Plus aria-hidden="true" size={15} />
                    Create a task
                  </button>
                )}
              </section>
            </div>
          </section>

          <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6" id="pipeline">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight">Deal pipeline</h2>
                <p className="mt-1 text-xs text-slate-500">A snapshot of active opportunities</p>
              </div>
            </div>
            <div className="grid snap-x snap-mandatory grid-flow-col auto-cols-[minmax(220px,1fr)] gap-3 overflow-x-auto pb-2 xl:grid-flow-row xl:grid-cols-4 xl:auto-cols-auto">
              {stages.map((stage) => (
                <div className="min-w-0 snap-start rounded-lg bg-slate-50 p-3.5" key={stage.name}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold">{stage.name}</h3>
                      <p className="mt-1 text-[11px] text-slate-500">{stage.amount} total</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {stage.deals.map((deal) => (
                      <article className="rounded-lg border border-slate-200 bg-white p-3" key={deal.name}>
                        <p className="text-xs font-medium leading-5 text-slate-800">{deal.name}</p>
                        <p className="mt-1 truncate text-[11px] text-slate-500">{deal.company}</p>
                        <p className="mt-3 text-xs font-semibold text-slate-800">{deal.value}</p>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" id="contacts">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-tight">Recent contacts</h2>
                  <p className="mt-1 text-xs text-slate-500">People your team is working with</p>
                </div>
                <Button
                  className="h-9 rounded-lg border-slate-200 bg-white px-3 text-xs text-slate-700 shadow-none hover:bg-slate-50"
                  onClick={() => setIsContactDialogOpen(true)}
                  variant="outline"
                >
                  Add contact
                </Button>
              </div>
              <div className="divide-y divide-slate-100">
                {filteredContacts.map((contact) => (
                  <div className="flex min-h-[68px] items-center gap-3 py-3" key={contact.id}>
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[11px] font-semibold text-emerald-800">
                      {contact.initials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800">{contact.name}</p>
                      <p className="mt-1 truncate text-[11px] text-slate-500">
                        {contact.title} at {contact.company}
                      </p>
                    </div>
                    <span
                      className={`hidden rounded-full px-2.5 py-1 text-[10px] font-medium sm:inline-flex ${
                        contact.status === "Qualified"
                          ? "bg-emerald-50 text-emerald-800"
                          : contact.status === "In progress"
                            ? "bg-sky-50 text-sky-800"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {contact.status}
                    </span>
                    <a
                      aria-label={`Email ${contact.name}`}
                      className="hidden size-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-50 hover:text-slate-700 sm:flex"
                      href={`mailto:${contact.email}`}
                    >
                      <ArrowUpRight aria-hidden="true" size={15} />
                    </a>
                  </div>
                ))}
                {filteredContacts.length === 0 && (
                  <p className="py-8 text-center text-xs text-slate-500">
                    No contacts match “{search}”.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" id="activity">
              <div className="mb-4 flex items-start justify-between">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-tight">Recent activity</h2>
                  <p className="mt-1 text-xs text-slate-500">Latest updates across the workspace</p>
                </div>
              </div>
              <div className="space-y-4">
                <Activity icon={<Check aria-hidden="true" size={13} />} title="Deal moved to proposal" subject="Regional rollout · Juniper Works" time="24 minutes ago" />
                <Activity icon={<UsersRound aria-hidden="true" size={13} />} title="New contact added" subject="Elliot Park · Fieldnote" time="2 hours ago" />
                <Activity icon={<ArrowDownRight aria-hidden="true" size={13} />} title="Note added to opportunity" subject="Operations suite · Common Ground" time="Yesterday" />
              </div>
              <a className="mt-5 inline-flex min-h-10 items-center text-xs font-medium text-emerald-800 hover:text-emerald-900" href="#activity">
                View activity
                <ArrowUpRight aria-hidden="true" className="ml-1" size={14} />
              </a>
            </section>
          </div>

          <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6" id="companies">
            <div className="mb-4">
              <h2 className="text-[15px] font-semibold tracking-tight">Companies</h2>
              <p className="mt-1 text-xs text-slate-500">Organizations connected to active opportunities</p>
            </div>
            <div className="grid gap-x-8 md:grid-cols-2">
              {companies.map((company) => (
                <div className="flex min-h-[68px] items-center gap-3 border-t border-slate-100 py-3" key={company.name}>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                    <Building2 aria-hidden="true" size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-800">{company.name}</p>
                    <p className="mt-1 truncate text-[11px] text-slate-500">{company.domain}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-medium text-slate-800">{company.value}</p>
                    <p className="mt-1 text-[10px] text-slate-500">{company.opportunities} open</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5" id="settings">
            <div className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <Settings2 aria-hidden="true" size={17} />
              </span>
              <div>
                <h2 className="text-xs font-semibold text-slate-800">Workspace settings</h2>
                <p className="mt-1 text-[11px] text-slate-500">Branding and team administration are planned for the next build phase.</p>
              </div>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-slate-600">Coming next</span>
          </section>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
            <span>Preview data only. Changes reset when you refresh.</span>
            <span>CRM workspace</span>
          </div>
        </main>
      </div>

      {isContactDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsContactDialogOpen(false)
          }}
        >
          <section
            aria-labelledby="new-contact-title"
            aria-modal="true"
            className="w-full max-w-[440px] rounded-2xl bg-white p-5 shadow-2xl shadow-slate-950/15 sm:p-6"
            onKeyDown={(event) => {
              if (event.key === "Escape") setIsContactDialogOpen(false)
            }}
            role="dialog"
          >
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold tracking-tight" id="new-contact-title">Add a contact</h2>
                <p className="mt-1 text-xs text-slate-500">Create a contact in this preview workspace.</p>
              </div>
              <button
                aria-label="Close dialog"
                className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                onClick={() => setIsContactDialogOpen(false)}
                type="button"
              >
                <X aria-hidden="true" size={17} />
              </button>
            </div>
            <form className="space-y-4" onSubmit={addContact}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name" name="firstName" required />
                <Field label="Last name" name="lastName" required />
              </div>
              <Field label="Email address" name="email" type="email" required />
              <Field label="Company" name="company" />
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <Button
                  className="h-10 rounded-lg border-slate-200 px-4 text-xs text-slate-700 shadow-none"
                  onClick={() => setIsContactDialogOpen(false)}
                  type="button"
                  variant="outline"
                >
                  Cancel
                </Button>
                <Button className="h-10 rounded-lg bg-emerald-700 px-4 text-xs text-white hover:bg-emerald-800" type="submit">
                  Add contact
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

function Metric({
  icon,
  label,
  value,
  change,
  trend,
}: {
  icon: ReactNode
  label: string
  value: string
  change: string
  trend: "up" | "down" | "neutral"
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <span className="flex size-8 items-center justify-center rounded-lg bg-slate-50 text-slate-600">
          {icon}
        </span>
      </div>
      <p className="text-[25px] font-semibold tracking-[-0.045em] text-slate-950">{value}</p>
      <p className="mt-2 flex items-center gap-1 text-[11px]">
        {trend === "up" && <ArrowUpRight aria-hidden="true" className="text-emerald-700" size={13} />}
        {trend === "down" && <ArrowDownRight aria-hidden="true" className="text-amber-700" size={13} />}
        <span
          className={
            trend === "up"
              ? "font-medium text-emerald-800"
              : trend === "down"
                ? "font-medium text-amber-800"
                : "text-slate-500"
          }
        >
          {change}
        </span>
        {trend === "up" && <span className="text-slate-400">vs last month</span>}
      </p>
    </section>
  )
}

function Activity({
  icon,
  title,
  subject,
  time,
}: {
  icon: ReactNode
  title: string
  subject: string
  time: string
}) {
  return (
    <div className="flex gap-3">
      <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-800">
        {icon}
      </span>
      <div className="min-w-0 flex-1 border-b border-slate-100 pb-3">
        <p className="text-xs font-medium text-slate-800">{title}</p>
        <p className="mt-1 truncate text-[11px] text-slate-500">{subject}</p>
        <p className="mt-1.5 text-[10px] text-slate-400">{time}</p>
      </div>
    </div>
  )
}

function Field({
  label,
  name,
  type = "text",
  required = false,
}: {
  label: string
  name: string
  type?: string
  required?: boolean
}) {
  return (
    <label className="block space-y-1.5 text-xs font-medium text-slate-700" htmlFor={name}>
      {label}
      <input
      autoComplete={
        name === "firstName"
          ? "given-name"
          : name === "lastName"
            ? "family-name"
            : name === "email"
              ? "email"
              : "organization"
      }
      autoFocus={name === "firstName"}
      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/10"
      id={name}
      name={name}
      required={required}
      type={type}
      />
    </label>
  )
}
