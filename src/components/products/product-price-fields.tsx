import { Form, InputNumber } from "antd";
import { customerTiers, priceFields, tierLabels } from "@/modules/products/domain/customer-pricing";

export function ProductPriceFields() {
  return <fieldset className="form-span-all"><legend>Precios unitarios sin IGV (S/)</legend>
    <div className="modal-form-grid modal-form-grid-3">
      {customerTiers.map((tier) => <Form.Item key={tier} name={priceFields[tier]} label={tierLabels[tier]}>
        <InputNumber stringMode min="0" max="999999999999.99999" precision={5} step="0.00001" placeholder="Sin tarifa" style={{ width: "100%" }} />
      </Form.Item>)}
    </div>
  </fieldset>;
}
