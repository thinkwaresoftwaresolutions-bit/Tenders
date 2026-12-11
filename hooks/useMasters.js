"use client";

import { useState, useEffect, useCallback } from "react";
import { getFirms } from "@/services/firmService";
import { getPartners } from "@/services/partnerService";
import { getDepartments } from "@/services/departmentService";
import { getWorkTypes } from "@/services/workTypeService";

export function useMasters({ activeOnly = true } = {}) {
  const [firms, setFirms] = useState([]);
  const [partners, setPartners] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [workTypes, setWorkTypes] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchMasters = useCallback(async () => {
    const [f, p, d, w] = await Promise.all([
      getFirms({ activeOnly }),
      getPartners({ activeOnly }),
      getDepartments({ activeOnly }),
      getWorkTypes({ activeOnly }),
    ]);
    return { f, p, d, w };
  }, [activeOnly]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchMasters();
      setFirms(res.f);
      setPartners(res.p);
      setDepartments(res.d);
      setWorkTypes(res.w);
    } catch (err) {
      console.error("Failed to load masters:", err);
    } finally {
      setLoading(false);
    }
  }, [fetchMasters]);

  useEffect(() => {
    let active = true;
    fetchMasters()
      .then((res) => {
        if (active) {
          setFirms(res.f);
          setPartners(res.p);
          setDepartments(res.d);
          setWorkTypes(res.w);
        }
      })
      .catch((err) => console.error("Failed to load masters:", err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchMasters]);

  return { firms, partners, departments, workTypes, loading, reload };
}
