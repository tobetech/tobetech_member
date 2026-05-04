'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { FiX } from 'react-icons/fi'

type Props = {
  productId: string
  productName: string
  isOpen: boolean
  onClose: () => void
  dateFilter?: string
}

type SmartcardRow = {
  id: string
  M_Name: string
  amount: number
  created_at: string
}

// 👉 helper: วันที่ปัจจุบัน (YYYY-MM-DD)
const getToday = () => {
  const d = new Date()
  return d.toISOString().split('T')[0]
}

export default function ProductDetailModal({
  productName,
  isOpen,
  onClose,
  dateFilter,
}: Props) {
  const [salesData, setSalesData] = useState<SmartcardRow[]>([])
  const [loading, setLoading] = useState(false)
  const [totalAmount, setTotalAmount] = useState(0)

  useEffect(() => {
    if (isOpen && productName) {
      fetchSalesData()
    }
  }, [isOpen, productName, dateFilter])

  const fetchSalesData = async () => {
    setLoading(true)

    const date = dateFilter || getToday()
    const startDate = `${date}T00:00:00`
    const endDate = `${date}T23:59:59`

    const { data, error } = await supabase
      .from('smartcard')
      .select('id, M_Name, amount, created_at')
      .eq('M_Name', productName)
      .not('M_Name', 'is', null)
      .gte('created_at', startDate)
      .lte('created_at', endDate)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('fetchSalesData error:', error)
      setSalesData([])
      setTotalAmount(0)
    } else {
      setSalesData(data || [])
      const total =
        data?.reduce((sum, row) => sum + Number(row.amount || 0), 0) || 0
      setTotalAmount(total)
    }

    setLoading(false)
  }

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('th-TH', {
      style: 'currency',
      currency: 'THB',
    }).format(amount)

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl mx-4 max-h-[85vh] flex flex-col">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b flex-shrink-0">
          <h3 className="text-lg font-bold text-gray-900">
            รายละเอียดการขาย: {productName}
          </h3>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-gray-100 transition"
          >
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto">
          {loading && (
            <div className="text-center text-gray-500">กำลังโหลดข้อมูล...</div>
          )}

          {!loading && salesData.length === 0 && (
            <div className="text-center text-gray-400">
              ไม่มีข้อมูลการขายในวันนี้
            </div>
          )}

          {!loading && salesData.length > 0 && (
            <>
              <table className="w-full text-sm border">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="p-2 border text-left">วันที่</th>
                    <th className="p-2 border text-right">จำนวนเงิน</th>
                  </tr>
                </thead>
                <tbody>
                  {salesData.map((row) => (
                    <tr key={row.id} className="hover:bg-gray-50">
                      <td className="p-2 border">
                        {new Date(row.created_at).toLocaleString('th-TH')}
                      </td>
                      <td className="p-2 border text-right">
                        {formatCurrency(row.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-4 text-right font-bold">
                รวมทั้งหมด: {formatCurrency(totalAmount)}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
