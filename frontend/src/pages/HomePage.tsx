import { Link } from 'react-router-dom';
import { ShieldCheck, Truck, CreditCard, Tag } from 'lucide-react';

const CATEGORIES = [
  { name: 'Eletrônicos', slug: 'eletronicos' },
  { name: 'Moda', slug: 'moda' },
  { name: 'Casa', slug: 'casa' },
  { name: 'Esportes', slug: 'esportes' },
];

const HIGHLIGHTS = [
  { icon: Truck, title: 'Frete grátis', desc: 'Na sua primeira compra' },
  { icon: CreditCard, title: 'Pagamento seguro', desc: 'Cartão, Pix ou boleto' },
  { icon: Tag, title: 'Ofertas diárias', desc: 'Descontos em várias categorias' },
  { icon: ShieldCheck, title: 'Compra garantida', desc: 'Devolução simples e gratuita' },
];

export function HomePage() {
  return (
    <div className="space-y-10 pb-12">
      <section className="bg-gradient-to-r from-brand-primary to-brand-secondary py-14 text-white">
        <div className="mx-auto max-w-6xl px-4">
          <h1 className="text-4xl font-black tracking-tight sm:text-5xl">
            FRETE GRÁTIS
          </h1>
          <p className="mt-2 text-lg text-blue-100">
            Na sua primeira compra no HTEasy Marketplace.
          </p>
          <Link
            to="/catalog"
            className="mt-6 inline-block rounded-md bg-brand-highlight px-6 py-3 font-bold text-brand-secondary transition hover:brightness-95"
          >
            Explorar ofertas
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HIGHLIGHTS.map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
            >
              <Icon className="mt-0.5 shrink-0 text-brand-primary" size={22} />
              <div>
                <h2 className="font-semibold text-gray-800">{title}</h2>
                <p className="text-sm text-gray-500">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4">
        <h2 className="mb-4 text-xl font-bold text-gray-800">Categorias populares</h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {CATEGORIES.map((category) => (
            <Link
              key={category.slug}
              to={`/catalog?category=${category.slug}`}
              className="rounded-lg border border-gray-200 bg-white p-6 text-center font-semibold text-gray-700 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-accent hover:text-brand-primary"
            >
              {category.name}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}