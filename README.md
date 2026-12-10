# Performans: funksiyalar və KPI
Fərdi keyfiyyət platformasından ayrı sistem. Yekun bal = 30% fərdi keyfiyyət + 30% vəzifə funksiyaları + 40% KPI.

- `apps-script/Code.gs`: Google Sheet-ə bağlı Apps Script (giriş, qiymətlər, təsdiq, HR paneli).
- Parollar repoda və Sheet-də açıq saxlanmır (Duz + SHA-256).

## Quraşdırma
1. Sheet: Extensions > Apps Script, `Code.gs` məzmununu yapışdırın, `setup()` funksiyasını bir dəfə işə salın.
2. Deploy > New deployment > Web app: Execute as **Me**, access **Anyone**.
3. Web app URL-ni `config.js` faylına yazın.
