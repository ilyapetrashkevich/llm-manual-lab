// Три дела. Номера — кириллические буквы. Входы уже содержат полную цену.
type Row = { id: string; kopecks: number };
const rows: Row[] = [{ id: 'в', kopecks: 4160 }, { id: 'а', kopecks: 160 }, { id: 'б', kopecks: 160 }];
const changed: Row[] = [rows[0], rows[1], { ...rows[2], id: 'а' }];

function total(items: Row[]): number {
  // Верните сумму только при полном составе. Иначе бросьте Error.
  throw Error('Заполните total и добавьте свои проверки');
}

console.log(total(rows));
// Проверьте changed, перестановку, пропуск и чужой номер.
// Ошибка при полном составе тоже должна быть видна.
